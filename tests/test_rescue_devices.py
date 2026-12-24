"""Check the read-only Ventoy inventory against disposable lsblk responses."""
import errno
import importlib.util
import json
import os
import subprocess
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import patch


spec = importlib.util.spec_from_file_location(
    "rescue_devices", Path(__file__).resolve().parents[1] / "native" / "workbench" / "media" / "rescue_devices.py")
devices = importlib.util.module_from_spec(spec)
spec.loader.exec_module(devices)


def disk(name, extra=()):
    return dict(type="disk", tran="usb", ro=False, serial=name, wwn=None,
                model="Fixture", size=32000, path="/dev/" + name, mountpoints=None,
                children=[
                    dict(partn=1, uuid=name + "-data", label="Ventoy", fstype="exfat",
                         ro=False, mountpoints=["/media/" + name], children=None),
                    dict(partn=2, label="VTOYEFI", fstype="vfat", mountpoints=None),
                    *extra,
                ])


class RescueDeviceInventory(unittest.TestCase):
    def discover(self, rows, storage):
        output = SimpleNamespace(stdout=json.dumps({"blockdevices": rows}).encode())
        with patch.object(devices.subprocess, "run", return_value=output) as command, \
             patch.object(devices.os.path, "ismount", return_value=True), \
             patch.object(devices.os, "ST_RDONLY", 1, create=True), \
             patch.object(devices.os, "statvfs", side_effect=storage, create=True):
            found = devices.linux_volumes()
        self.assertEqual(command.call_args.args[0][0], "lsblk")
        self.assertTrue(command.call_args.kwargs["check"])
        return found

    def test_ambiguous_mount_roots_are_never_offered_for_selection(self):
        def storage(_):
            return SimpleNamespace(f_flag=0, f_bavail=8, f_frsize=4096)

        for alias in ("/media/shared", "/media/shared/"):
            with self.subTest(alias=alias):
                first, second = disk("shared"), disk("other")
                second["children"][0]["mountpoints"] = [alias]
                with self.assertRaises(ValueError) as caught:
                    self.discover([first, second], storage)
                self.assertEqual(str(caught.exception),
                                 "Multiple Ventoy entries share a mount point. Check the mounts and try again.")
                rows = [disk("before"), second, disk("shared-copy"), first, disk("after")]
                found = self.discover(rows, storage)
                self.assertEqual([row["root"] for row in found],
                                 ["/media/before", "/media/shared-copy", "/media/after"])

                # Only otherwise eligible rows participate in the selector's count.
                second["ro"] = True
                found = self.discover([first, second], storage)
                self.assertEqual([row["id"] for row in found], ["shared|shared-data"])

    def test_ambiguous_roots_do_not_hide_the_first_mount_error(self):
        denied = PermissionError("cannot inspect mount")

        def storage(root):
            if root == "/media/denied":
                raise denied
            if root == "/media/failed":
                raise OSError(errno.EIO, "second failure")
            return SimpleNamespace(f_flag=0, f_bavail=8, f_frsize=4096)

        other = disk("other")
        other["children"][0]["mountpoints"] = ["/media/shared"]
        rows = [disk("denied"), other, disk("failed"), disk("shared")]
        with self.assertRaises(PermissionError) as caught:
            self.discover(rows, storage)
        self.assertIs(caught.exception, denied)
        found = self.discover([*rows, disk("available")], storage)
        self.assertEqual([row["root"] for row in found], ["/media/available"])

    def test_disappearing_mount_does_not_hide_another_eligible_usb(self):
        def storage(root):
            if root == "/media/removed":
                raise FileNotFoundError(root)
            return SimpleNamespace(f_flag=0, f_bavail=8, f_frsize=4096)

        found = self.discover([disk("removed"), disk("available")], storage)
        self.assertEqual([(row["root"], row["id"], row["free"]) for row in found],
                         [("/media/available", "available|available-data", 32768)])

    def test_failed_mount_query_does_not_hide_independent_candidates(self):
        for code in (errno.ENODEV, errno.EIO, errno.EACCES):
            with self.subTest(code=code):
                def storage(root):
                    if root == "/media/unavailable":
                        raise OSError(code, "mount query failed")
                    return SimpleNamespace(f_flag=0, f_bavail=8, f_frsize=4096)

                found = self.discover([disk("first"), disk("unavailable"), disk("last")], storage)
                self.assertEqual([(row["id"], row["free"]) for row in found],
                                 [("first|first-data", 32768), ("last|last-data", 32768)])

    def test_no_eligible_candidate_preserves_the_first_query_error(self):
        first = PermissionError("cannot inspect mount")

        def storage(root):
            if root == "/media/denied":
                raise first
            if root == "/media/failed":
                raise OSError(errno.EIO, "second failure")
            if root == "/media/removed":
                raise FileNotFoundError(root)
            return SimpleNamespace(f_flag=1, f_bavail=0, f_frsize=4096)

        self.assertEqual(self.discover([disk("removed")], storage), [])
        with self.assertRaises(PermissionError) as caught:
            self.discover([disk("denied"), disk("failed"), disk("removed"), disk("readonly")], storage)
        self.assertIs(caught.exception, first)

    def test_active_efi_or_live_medium_excludes_its_whole_disk(self):
        def storage(root):
            self.assertEqual(root, "/media/available")
            return SimpleNamespace(f_flag=0, f_bavail=8, f_frsize=4096)

        for mount in ("/efi", "/run/live/medium"):
            with self.subTest(mount=mount):
                sibling = disk("sibling")
                sibling["children"][1]["mountpoints"] = [None, mount]
                nested = disk("nested", [dict(partn=3, mountpoints=None, children=[
                    dict(mountpoints=[mount], children=None)])])
                found = self.discover([sibling, disk("available"), nested], storage)
                self.assertEqual([row["root"] for row in found], ["/media/available"])

    def test_similarly_named_user_mounts_are_not_boot_markers(self):
        roots = ["/media/efi", "/efi-backup", "/media/run/live/medium", "/run/live/medium-copy"]
        rows = [disk(str(i)) for i in range(len(roots))]
        for row, root in zip(rows, roots):
            row["children"][0]["mountpoints"] = [root]
        found = self.discover(rows, lambda _: SimpleNamespace(f_flag=0, f_bavail=8, f_frsize=4096))
        self.assertEqual([row["root"] for row in found], roots)

    def test_nullable_fields_do_not_bypass_system_or_read_only_checks(self):
        blocked = disk("system", [dict(partn=3, mountpoints=["/boot"], children=None)])
        unmounted = disk("unmounted")
        unmounted["children"][0]["mountpoints"] = None
        found = self.discover([blocked, unmounted, disk("readonly")],
                              lambda _: SimpleNamespace(f_flag=1, f_bavail=0, f_frsize=4096))
        self.assertEqual(found, [])


class WindowsRescueDeviceInventory(unittest.TestCase):
    @unittest.skipUnless(os.name == "nt", "requires Windows PowerShell")
    def test_unplugged_disk_keeps_other_candidates_visible(self):
        # Real Windows PowerShell executes the production pipeline, with only
        # these read-only storage cmdlets replaced by deterministic fixtures.
        fixture = r"""
function Get-Disk {
    for ($n=1; $n -le 4; $n++) {
        [pscustomobject]@{Number=$n; BusType='USB'; UniqueId="disk-$n";
            FriendlyName='Fixture'; Size=64000; IsBoot=$false; IsSystem=($n -eq 4);
            IsOffline=$false; IsReadOnly=$false}
    }
}
function Get-Partition {
    [CmdletBinding()] param($DiskNumber)
    if ($DiskNumber -eq 1) { throw 'Device removed after Get-Disk' }
    [pscustomobject]@{PartitionNumber=1; Disk=$DiskNumber; DriveLetter='Q'; Offset=4096}
    [pscustomobject]@{PartitionNumber=2; Disk=$DiskNumber}
}
function Get-Volume {
    [CmdletBinding()] param([Parameter(ValueFromPipeline)]$Part)
    process {
        if ($Part.Disk -eq 2 -and $Part.PartitionNumber -eq 1) { throw 'Data volume removed' }
        if ($Part.PartitionNumber -eq 2) {
            [pscustomobject]@{FileSystem='FAT32'; FileSystemLabel='VTOYEFI'}
        } else {
            [pscustomobject]@{FileSystem='exFAT'; FileSystemLabel='Ventoy';
                UniqueId='volume-3'; Path='fixture-guid'; SizeRemaining=32768}
        }
    }
}
"""
        real_run = subprocess.run

        def run(args, **kwargs):
            return real_run([*args[:-1], fixture + args[-1]], **kwargs)

        with patch.object(devices.subprocess, "run", side_effect=run):
            found = devices.windows_volumes()
        self.assertEqual([(row["disk"], row["id"], row["free"]) for row in found],
                         [("3", "disk-3|volume-3|4096", 32768)])


if __name__ == "__main__":
    unittest.main()
