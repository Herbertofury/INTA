"""Check the read-only Ventoy inventory against disposable lsblk responses."""
import importlib.util
import json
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

    def test_nullable_fields_do_not_bypass_system_or_read_only_checks(self):
        blocked = disk("system", [dict(partn=3, mountpoints=["/boot"], children=None)])
        unmounted = disk("unmounted")
        unmounted["children"][0]["mountpoints"] = None
        found = self.discover([blocked, unmounted, disk("readonly")],
                              lambda _: SimpleNamespace(f_flag=1, f_bavail=0, f_frsize=4096))
        self.assertEqual(found, [])


if __name__ == "__main__":
    unittest.main()
