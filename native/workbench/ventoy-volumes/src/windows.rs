use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use wmi::WMIConnection;

// The storage provider uses the same disk, partition and volume identities as
// Get-Disk/Get-Partition/Get-Volume, without a PowerShell process or a console.
#[derive(Deserialize)]
#[serde(rename = "MSFT_Disk", rename_all = "PascalCase")]
struct Disk {
    number: u32,
    unique_id: Option<String>,
    friendly_name: Option<String>,
    size: u64,
    is_boot: Option<bool>,
    is_system: Option<bool>,
    is_offline: Option<bool>,
    is_read_only: Option<bool>,
}

#[derive(Deserialize)]
#[serde(rename = "MSFT_Partition", rename_all = "PascalCase")]
struct Partition {
    #[serde(rename = "__Path")]
    object_path: String,
    partition_number: u32,
    offset: u64,
    is_read_only: Option<bool>,
    is_offline: Option<bool>,
    is_boot: Option<bool>,
    is_system: Option<bool>,
}

#[derive(Deserialize)]
#[serde(rename = "MSFT_PartitionToVolume")]
struct PartitionToVolume {}

#[derive(Deserialize)]
#[serde(rename = "MSFT_Volume", rename_all = "PascalCase")]
struct Volume {
    file_system: Option<String>,
    file_system_label: Option<String>,
    drive_letter: Option<String>,
    unique_id: Option<String>,
    path: Option<String>,
    size_remaining: Option<u64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Candidate {
    root: String,
    id: String,
    model: Option<String>,
    capacity: u64,
    free: u64,
    filesystem: String,
    bus: &'static str,
    partition: u32,
    disk: String,
    label: Option<String>,
    volume_path: String,
}

fn eligible_disk(disk: &Disk) -> bool {
    disk.unique_id.as_deref().is_some_and(|id| !id.is_empty())
        && [
            disk.is_boot,
            disk.is_system,
            disk.is_offline,
            disk.is_read_only,
        ] == [Some(false); 4]
}

fn make_candidate(
    disk: &Disk,
    partition: &Partition,
    data: Volume,
    efi: Volume,
) -> Option<Candidate> {
    if [
        partition.is_read_only,
        partition.is_offline,
        partition.is_boot,
        partition.is_system,
    ] != [Some(false); 4]
        || !efi
            .file_system_label
            .as_deref()?
            .eq_ignore_ascii_case("VTOYEFI")
        || !efi
            .file_system
            .as_deref()?
            .to_ascii_uppercase()
            .starts_with("FAT")
    {
        return None;
    }
    let filesystem = data.file_system?;
    if !matches!(
        filesystem.to_ascii_uppercase().as_str(),
        "NTFS" | "EXFAT" | "FAT32"
    ) {
        return None;
    }
    let letter = data.drive_letter?;
    if !(letter.len() == 1 && letter.as_bytes()[0].is_ascii_alphabetic()) {
        return None;
    }
    let volume_path = data.path?;
    let volume_id = data.unique_id.filter(|s| !s.is_empty())?;
    // Use only an actual volume GUID for writes. Never accept a letter or a
    // directory from this field even when the drive letter itself is valid.
    let guid = volume_path
        .strip_prefix(r"\\?\Volume{")?
        .strip_suffix("}\\")?;
    if guid.len() != 36
        || guid.bytes().enumerate().any(|(i, value)| {
            if matches!(i, 8 | 13 | 18 | 23) {
                value != b'-'
            } else {
                !value.is_ascii_hexdigit()
            }
        })
    {
        return None;
    }

    Some(Candidate {
        root: format!("{}:\\", letter.to_ascii_uppercase()),
        id: format!(
            "{}|{volume_id}|{}",
            disk.unique_id.as_ref()?,
            partition.offset
        ),
        model: disk.friendly_name.clone(),
        capacity: disk.size,
        free: data.size_remaining?,
        filesystem,
        bus: "USB",
        partition: partition.partition_number,
        disk: disk.number.to_string(),
        label: data.file_system_label,
        volume_path,
    })
}

fn associated_volume(connection: &WMIConnection, partition: &Partition) -> Option<Volume> {
    let mut volumes = connection
        .associators::<Volume, PartitionToVolume>(&partition.object_path)
        .ok()?;
    if volumes.len() == 1 {
        volumes.pop()
    } else {
        None
    }
}

pub fn candidates() -> Result<Vec<Candidate>> {
    let connection = WMIConnection::with_namespace_path(r"ROOT\Microsoft\Windows\Storage")
        .context("Could not open the Windows Storage provider")?;
    // Bus type 7 is USB. Query partitions only for eligible USB disks.
    let disks = connection
        .raw_query::<Disk>("SELECT * FROM MSFT_Disk WHERE BusType = 7")
        .context("Could not list Windows USB disks")?;
    let mut found = Vec::new();
    for disk in disks.iter().filter(|disk| eligible_disk(disk)) {
        // A disk can disappear during this scan. Refuse that device and continue.
        let query = format!(
            "SELECT * FROM MSFT_Partition WHERE DiskNumber = {} AND (PartitionNumber = 1 OR PartitionNumber = 2)",
            disk.number
        );
        let Ok(parts) = connection.raw_query::<Partition>(query) else {
            continue;
        };
        let (Some(data), Some(efi)) = (
            parts.iter().find(|p| p.partition_number == 1),
            parts.iter().find(|p| p.partition_number == 2),
        ) else {
            continue;
        };
        if let (Some(efi_volume), Some(data_volume)) = (
            associated_volume(&connection, efi),
            associated_volume(&connection, data),
        ) && let Some(candidate) = make_candidate(disk, data, data_volume, efi_volume)
        {
            found.push(candidate);
        }
    }
    found.sort_unstable_by(|a, b| a.root.cmp(&b.root));
    Ok(found)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn disk() -> Disk {
        Disk {
            number: 3,
            unique_id: Some("disk-id".into()),
            friendly_name: Some("USB fixture".into()),
            size: 16_000_000_000,
            is_boot: Some(false),
            is_system: Some(false),
            is_offline: Some(false),
            is_read_only: Some(false),
        }
    }

    fn partition() -> Partition {
        Partition {
            object_path: String::new(),
            partition_number: 1,
            offset: 1048576,
            is_read_only: Some(false),
            is_offline: Some(false),
            is_boot: Some(false),
            is_system: Some(false),
        }
    }

    fn volume() -> Volume {
        Volume {
            file_system: Some("exFAT".into()),
            file_system_label: Some("Ventoy".into()),
            drive_letter: Some("X".into()),
            unique_id: Some("volume-id".into()),
            path: Some(r"\\?\Volume{cc39d719-3a52-4d53-a7a5-c5f315eee443}\".into()),
            size_remaining: Some(10_000_000_000),
        }
    }

    fn efi() -> Volume {
        Volume {
            file_system: Some("FAT".into()),
            file_system_label: Some("VTOYEFI".into()),
            drive_letter: None,
            unique_id: None,
            path: None,
            size_remaining: None,
        }
    }

    #[test]
    fn reports_a_mounted_ventoy_volume_and_stable_identity() {
        let candidate = make_candidate(&disk(), &partition(), volume(), efi()).unwrap();
        assert_eq!(candidate.root, "X:\\");
        assert_eq!(candidate.id, "disk-id|volume-id|1048576");
        assert_eq!(candidate.free, 10_000_000_000);
    }

    #[test]
    fn rejects_system_and_unknown_disk_state() {
        let mut system = disk();
        system.is_system = Some(true);
        assert!(!eligible_disk(&system));
        system.is_system = None;
        assert!(!eligible_disk(&system));
    }

    #[test]
    fn rejects_replaced_or_incomplete_volume_and_wrong_efi() {
        let mut protected = partition();
        protected.is_read_only = Some(true);
        assert!(make_candidate(&disk(), &protected, volume(), efi()).is_none());
        let mut data = volume();
        data.path = Some("X:\\".into());
        assert!(make_candidate(&disk(), &partition(), data, efi()).is_none());
        let mut missing = volume();
        missing.drive_letter = None;
        assert!(make_candidate(&disk(), &partition(), missing, efi()).is_none());
        let mut other_efi = efi();
        other_efi.file_system_label = Some("SYSTEM".into());
        assert!(make_candidate(&disk(), &partition(), volume(), other_efi).is_none());
    }

    #[test]
    #[ignore = "requires the Windows Storage provider and a normal system volume"]
    fn live_windows_storage_provider_contract() -> Result<()> {
        let connection = WMIConnection::with_namespace_path(r"ROOT\Microsoft\Windows\Storage")?;
        let parts: Vec<Partition> =
            connection.raw_query("SELECT * FROM MSFT_Partition WHERE IsBoot = TRUE")?;
        let mut verified = false;
        for part in parts {
            let volumes = connection.associators::<Volume, PartitionToVolume>(&part.object_path)?;
            verified |= volumes.iter().any(|volume| {
                volume.file_system.is_some()
                    && volume
                        .drive_letter
                        .as_ref()
                        .is_some_and(|value| value.len() == 1)
                    && volume.unique_id.is_some()
                    && volume.path.as_deref().is_some_and(|path| {
                        path.starts_with(r"\\?\Volume{") && path.ends_with("}\\")
                    })
                    && volume.size_remaining.is_some()
            });
        }
        assert!(
            verified,
            "The host system volume did not provide the expected storage fields"
        );
        candidates()?;
        Ok(())
    }
}
