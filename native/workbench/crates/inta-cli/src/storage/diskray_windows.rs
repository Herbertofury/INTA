//! Bounded, read-only directory enumeration adapted from DiskRay src/scan.rs
//! at 6972225669eec30b5a14db9ba87f2c12f1badf32 (MIT, Kenshin9977).

use super::ScanEntry;
use std::{
    ffi::OsString,
    fs::{self, File, OpenOptions},
    io,
    mem::{offset_of, size_of_val},
    os::windows::{ffi::OsStringExt, fs::OpenOptionsExt, io::AsRawHandle},
    path::{Component, Path, PathBuf},
};
use windows_sys::Win32::{
    Foundation::{
        ERROR_INVALID_FUNCTION, ERROR_INVALID_PARAMETER, ERROR_NO_MORE_FILES, ERROR_NOT_SUPPORTED,
    },
    Storage::FileSystem::{
        FILE_ATTRIBUTE_DIRECTORY, FILE_ATTRIBUTE_REPARSE_POINT, FILE_FLAG_BACKUP_SEMANTICS,
        FILE_FLAG_OPEN_REPARSE_POINT, FILE_FULL_DIR_INFO, FILE_LIST_DIRECTORY,
        FILE_READ_ATTRIBUTES, FileFullDirectoryInfo, FileFullDirectoryRestartInfo,
        GetFileInformationByHandleEx, GetFinalPathNameByHandleW,
    },
};

const BUFFER_BYTES: usize = 64 * 1024;
const NAME_OFFSET: usize = offset_of!(FILE_FULL_DIR_INFO, FileName);

fn open_directory(path: &Path, root: &Path, name: &mut [u16]) -> io::Result<File> {
    let handle = OpenOptions::new()
        .access_mode(FILE_LIST_DIRECTORY | FILE_READ_ATTRIBUTES)
        .custom_flags(FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT)
        .open(path)?;
    let metadata = handle.metadata()?;
    if !metadata.is_dir() || super::reparse(&metadata) {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "Unsafe directory",
        ));
    }
    // The handle pins the directory while we enumerate it. Verify the resolved
    // scope on the handle because an ancestor could have changed after listing.
    let count = unsafe {
        GetFinalPathNameByHandleW(
            handle.as_raw_handle(),
            name.as_mut_ptr(),
            name.len() as u32,
            0,
        )
    } as usize;
    if count == 0
        || count >= name.len()
        || !PathBuf::from(OsString::from_wide(&name[..count])).starts_with(root)
    {
        return Err(io::Error::new(
            io::ErrorKind::PermissionDenied,
            "Directory left scan scope",
        ));
    }
    Ok(handle)
}

fn invalid_record() -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, "Malformed directory record")
}

fn read_batch(
    mut bytes: &[u8],
    parent: &Path,
    emit: &mut impl FnMut(ScanEntry) -> bool,
) -> io::Result<bool> {
    loop {
        if bytes.len() < NAME_OFFSET {
            return Err(invalid_record());
        }
        let field = |offset| u32::from_le_bytes(bytes[offset..offset + 4].try_into().unwrap());
        let next = field(offset_of!(FILE_FULL_DIR_INFO, NextEntryOffset)) as usize;
        let length = field(offset_of!(FILE_FULL_DIR_INFO, FileNameLength)) as usize;
        let end = NAME_OFFSET.checked_add(length).ok_or_else(invalid_record)?;
        if length == 0
            || !length.is_multiple_of(2)
            || end > bytes.len()
            || (next != 0 && (next < end || next > bytes.len()))
        {
            return Err(invalid_record());
        }
        let encoded = bytes[NAME_OFFSET..end]
            .as_chunks::<2>()
            .0
            .iter()
            .map(|&unit| u16::from_le_bytes(unit))
            .collect::<Vec<_>>();
        if encoded != [b'.' as u16] && encoded != [b'.' as u16, b'.' as u16] {
            let name = OsString::from_wide(&encoded);
            let mut components = Path::new(&name).components();
            if !matches!(components.next(), Some(Component::Normal(_)))
                || components.next().is_some()
                || encoded.contains(&0)
            {
                return Err(invalid_record());
            }
            let attrs = field(offset_of!(FILE_FULL_DIR_INFO, FileAttributes));
            let entry = if attrs & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
                ScanEntry::Reparse
            } else if attrs & FILE_ATTRIBUTE_DIRECTORY != 0 {
                ScanEntry::Directory(parent.join(name))
            } else {
                let offset = offset_of!(FILE_FULL_DIR_INFO, EndOfFile);
                let size = i64::from_le_bytes(bytes[offset..offset + 8].try_into().unwrap());
                ScanEntry::File(
                    parent.join(name),
                    u64::try_from(size).map_err(|_| invalid_record())?,
                )
            };
            if !emit(entry) {
                return Ok(false);
            }
        }
        if next == 0 {
            return Ok(true);
        }
        bytes = &bytes[next..];
    }
}

fn list_dir(
    handle: &File,
    parent: &Path,
    buffer: &mut [u64],
    emit: &mut impl FnMut(ScanEntry) -> bool,
) -> io::Result<bool> {
    let mut first = true;
    loop {
        let class = if first {
            FileFullDirectoryRestartInfo
        } else {
            FileFullDirectoryInfo
        };
        let bytes = size_of_val(buffer);
        // A u64 buffer supplies the alignment the API requires. Each successful
        // call returns records linked by offsets inside the supplied buffer.
        let result = unsafe {
            GetFileInformationByHandleEx(
                handle.as_raw_handle(),
                class,
                buffer.as_mut_ptr().cast(),
                bytes as u32,
            )
        };
        if result == 0 {
            let error = io::Error::last_os_error();
            match error.raw_os_error().map(|value| value as u32) {
                Some(ERROR_NO_MORE_FILES) => return Ok(true),
                Some(ERROR_INVALID_FUNCTION | ERROR_INVALID_PARAMETER | ERROR_NOT_SUPPORTED)
                    if first =>
                {
                    // Older filesystems can provide ordinary enumeration without this API.
                    for item in fs::read_dir(parent)? {
                        let entry = item
                            .and_then(|item| {
                                let metadata = item.metadata()?;
                                Ok(if super::reparse(&metadata) {
                                    ScanEntry::Reparse
                                } else if metadata.is_dir() {
                                    ScanEntry::Directory(item.path())
                                } else if metadata.is_file() {
                                    ScanEntry::File(item.path(), metadata.len())
                                } else {
                                    ScanEntry::Other
                                })
                            })
                            .unwrap_or(ScanEntry::Unavailable);
                        if !emit(entry) {
                            return Ok(false);
                        }
                    }
                    return Ok(true);
                }
                _ => return Err(error),
            }
        }
        first = false;
        // The buffer was initialized before the call, so reading its byte view
        // is valid. read_batch checks every offset and name length before use.
        let records = unsafe { std::slice::from_raw_parts(buffer.as_ptr().cast::<u8>(), bytes) };
        if !read_batch(records, parent, emit)? {
            return Ok(false);
        }
    }
}

pub(super) fn visit_entries(root: &Path, mut visit: impl FnMut(ScanEntry) -> bool) {
    let mut stack = vec![root.to_path_buf()];
    let mut buffer = vec![0u64; BUFFER_BYTES / 8];
    let mut resolved_name = vec![0u16; 32768];
    if !visit(ScanEntry::Directory(root.to_path_buf())) {
        return;
    }
    while let Some(parent) = stack.pop() {
        let result = open_directory(&parent, root, &mut resolved_name).and_then(|handle| {
            list_dir(&handle, &parent, &mut buffer, &mut |entry| {
                if let ScanEntry::Directory(path) = &entry {
                    stack.push(path.clone());
                }
                visit(entry)
            })
        });
        match result {
            Ok(true) => (),
            Ok(false) => return,
            Err(_) if visit(ScanEntry::Unavailable) => (),
            Err(_) => return,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enumerates_unicode_filenames_across_multiple_batches() -> anyhow::Result<()> {
        let root = tempfile::tempdir()?;
        let inner = root.path().join("nested");
        fs::create_dir(&inner)?;
        let name = "é".repeat(108);
        for index in 0..300 {
            File::create(inner.join(format!("{index:03}-{name}")))?;
        }
        fs::write(root.path().join("one.bin"), b"inta")?;
        let result = super::super::scan(root.path())?;
        assert_eq!(result["fileCount"], 301);
        assert_eq!(result["logicalBytes"], 4);
        assert_eq!(result["readErrors"], 0);
        assert_eq!(result["scanTruncated"], false);
        Ok(())
    }

    #[test]
    fn rejects_a_record_without_enough_name_bytes() {
        let mut bytes = vec![0u8; NAME_OFFSET + 2];
        let offset = offset_of!(FILE_FULL_DIR_INFO, FileNameLength);
        bytes[offset..offset + 4].copy_from_slice(&8u32.to_le_bytes());
        let result = read_batch(&bytes, Path::new("."), &mut |_| {
            panic!("invalid record emitted")
        });
        assert_eq!(result.unwrap_err().kind(), io::ErrorKind::InvalidData);
    }
}
