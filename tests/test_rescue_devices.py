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
