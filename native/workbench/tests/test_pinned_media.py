"""Exercise the bundled Workbench downloader with a genuine El Torito fixture."""
import argparse
import copy
from contextlib import nullcontext
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import struct
import sys
import tempfile
import unittest
from unittest.mock import Mock, patch

parser = argparse.ArgumentParser(add_help=False)
parser.add_argument("--payload", type=Path)
options, remaining_args = parser.parse_known_args()
WORKBENCH = options.payload.resolve() if options.payload else Path(__file__).resolve().parents[1]
sys.path.insert(0, str(WORKBENCH))
spec = importlib.util.spec_from_file_location("workbench_media", WORKBENCH / "media/inta-media.py")
media = importlib.util.module_from_spec(spec)
spec.loader.exec_module(media)
sys.path.pop(0)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def boot_fixture():
    image = bytearray(24 * 2048)
    for sector, kind in ((16, 1), (17, 0), (18, 255)):
        offset = sector * 2048
        image[offset:offset+7] = bytes([kind]) + b"CD001\x01"
    image[16*2048+40:16*2048+44] = b"INTA"
    image[17*2048+7:17*2048+30] = b"EL TORITO SPECIFICATION"
    struct.pack_into("<I", image, 17*2048+71, 20)
    offset = 20*2048
    image[offset] = 1
    image[offset+30:offset+32] = b"\x55\xaa"
    struct.pack_into("<H", image, offset+28, -(1 + 0xaa55) & 0xffff)
    image[offset+32] = 0x88
    struct.pack_into("<HI", image, offset+38, 4, 21)
    return bytes(image)


class Fixture:
    def __init__(self):
        self.iso = boot_fixture()
        self.digest = sha(self.iso)
        self.tag = "rescue-12.1"
        self.channel = {"schemaVersion": 1, "tag": self.tag, "qualification": "historical-recovery",
                        "sha256": self.digest, "scannerWarning": "Example offline-only warning."}
        self.api = media.RELEASE_API + self.tag
        self.base = media.ASSET_ROOT + self.tag + "/"
        self.urls = {}
        self.assets = {}
        self.requests = []
        self.reads = []
        self.add(media.SUMS, f"{self.digest}  {media.ISO}\n".encode("ascii"))
        parts = []
        for index, chunk in enumerate((self.iso[:13000], self.iso[13000:41000], self.iso[41000:]), 1):
            name = f"{media.ISO}.part{index:03d}"
            self.add(name, chunk)
            parts.append({"name":name, "size":len(chunk), "sha256":sha(chunk)})
        self.parts = {"schemaVersion":1, "filename":media.ISO, "size":len(self.iso),
                      "sha256":self.digest, "parts":parts}
        self.set_parts()

    def add(self, name, data):
        self.urls[self.base + name] = data
        self.assets[name] = {"name":name, "size":len(data), "browser_download_url":self.base+name,
                             "digest":"sha256:"+sha(data)}

    def set_parts(self):
        self.add(media.PARTS, json.dumps(self.parts).encode())

    def open(self, url, timeout):
        self.requests.append(url)
        if url == self.api:
            data = json.dumps({"tag_name":self.tag, "draft":False, "prerelease":False,
                               "assets":list(self.assets.values())}).encode()
        else:
            data = self.urls[url]
        reads = self.reads
        class CheckedReader(io.BytesIO):
            def read(self, size=-1):
                if not 0 < size <= 1024*1024+1:
                    raise AssertionError(f"Unexpected unbounded or oversized read {size}")
                reads.append(size)
                return super().read(size)
        return CheckedReader(data)

    def run(self, dest, reviewed=True):
        with patch.object(media, "download_channel", return_value=self.channel), \
                patch.object(media.urllib.request, "build_opener", return_value=self):
            return media.download_release(dest, copy.deepcopy(self.channel) if reviewed else None)

    def target(self, dest):
        return dest / f"{self.tag}-{self.digest[:12]}"


class WorkbenchMediaTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="inta-rescue-media-test-")
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.fixture = Fixture()

    def test_bundled_channel_and_warning(self):
        c = media.download_channel()
        self.assertRegex(c["tag"], r"^rescue-[0-9]+\.[0-9]+$")
        if c["qualification"] == "historical-recovery":
            self.assertTrue(c["scannerWarning"].strip())
        with self.assertRaisesRegex(ValueError, "scanner warning"):
            self.fixture.run(self.root, reviewed=False)
        self.assertEqual(self.fixture.requests, [])

    def test_dialog_shows_full_warning_before_selection_or_download(self):
        messages, chooser, start = Mock(), Mock(), Mock()
        parent = object()
        channel = self.fixture.channel
        with patch.object(media, "download_channel", return_value=channel):
            messages.askokcancel.return_value = False
            media.choose_download(parent, messages, chooser, start)
            title, body = messages.askokcancel.call_args.args
            self.assertIn("Historical", title)
            self.assertIn(channel["tag"], body)
            self.assertIn(channel["scannerWarning"], body)
            self.assertEqual(messages.askokcancel.call_args.kwargs["default"], "cancel")
            chooser.askdirectory.assert_not_called()
            start.assert_not_called()
            messages.askokcancel.return_value = True
            chooser.askdirectory.return_value = str(self.root)
            media.choose_download(parent, messages, chooser, start)
        self.assertEqual(start.call_args.args[1:], (media.download_release, self.root, channel))

    def test_verified_parts_and_networkless_repeat(self):
        f = self.fixture
        f.run(self.root)
        target = f.target(self.root)
        self.assertEqual((target / media.ISO).read_bytes(), f.iso)
        self.assertEqual(media.verify_iso(target / media.ISO, f.digest)["bootEntries"], ["bios"])
        self.assertEqual(media.image_digest(target / media.ISO), f.digest)
        self.assertEqual(f.requests, [f.api]+[f.base+n for n in
                        (media.SUMS, media.PARTS, *[p["name"] for p in f.parts["parts"]])])
        self.assertTrue(f.reads)
        requests=len(f.requests)
        f.run(self.root)
        self.assertEqual(requests, len(f.requests))

    def test_monolithic_release(self):
        f = self.fixture
        f.add(media.ISO, f.iso)
        f.run(self.root)
        self.assertEqual((f.target(self.root) / media.ISO).read_bytes(), f.iso)
        self.assertNotIn(f.base+media.PARTS, f.requests)

    def test_damage_does_not_publish_or_touch_earlier_release(self):
        previous = self.root / "earlier-release"
        previous.mkdir()
        old = previous / media.ISO
        old.write_bytes(b"preserved")
        mutations = ("corrupt-part","truncated","manifest-order","mismatched-tag","wrong-pin",
                     "oversized","duplicate","wrong-part-digest","oversized-checksums")
        for mutation in mutations:
            with self.subTest(mutation=mutation):
                f = Fixture()
                n = f.parts["parts"][1]["name"]
                if mutation == "corrupt-part":
                    f.urls[f.base+n] = b"x"*len(f.urls[f.base+n])
                elif mutation == "truncated":
                    f.urls[f.base+n] = f.urls[f.base+n][:-1]
                elif mutation == "manifest-order":
                    f.parts["parts"].reverse()
                    f.set_parts()
                elif mutation == "mismatched-tag":
                    f.assets[n]["browser_download_url"] = media.ASSET_ROOT+"rescue-11.1/"+n
                elif mutation == "wrong-pin":
                    f.channel["sha256"] = "0"*64
                elif mutation == "oversized":
                    f.assets[n]["size"] = media.MAX_PART+1
                elif mutation == "duplicate":
                    f.assets["extra"] = f.assets[n]
                elif mutation == "wrong-part-digest":
                    f.assets[n]["digest"] = "sha256:"+"0"*64
                else:
                    f.assets[media.SUMS]["size"] = 65537
                with self.assertRaises(ValueError):
                    f.run(self.root)
                self.assertEqual(list(self.root.iterdir()), [previous])
                self.assertEqual(old.read_bytes(), b"preserved")

    def test_damaged_existing_exact_target_is_never_overwritten(self):
        f = self.fixture
        target = f.target(self.root)
        target.mkdir()
        (target / media.ISO).write_bytes(b"previous")
        (target / media.SUMS).write_text(f"{f.digest}  {media.ISO}\n", encoding="ascii")
        with self.assertRaises(ValueError):
            f.run(self.root)
        self.assertEqual((target / media.ISO).read_bytes(), b"previous")
        self.assertEqual(f.requests, [])


class BootProfileTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix='inta-boot-profile-')
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.volume = root / 'volume'
        self.volume.mkdir()
        self.images = [root / name for name in media.BOOT_IMAGES['combined']]
        self.payload = boot_fixture()
        for image in self.images:
            image.write_bytes(self.payload)
        self.config = self.volume / 'ventoy/ventoy.json'
        self.config.parent.mkdir()
        self.config.write_text('{"theme":{"file":"/old.txt"},"menu_alias":[{"image":"/other.iso","alias":"Other"}]}')
        (self.volume / 'other.iso').write_bytes(b'preserve this unrelated image')
        self.original = self.config.read_bytes()
        self.device = {'id':'fixture-usb', 'filesystem':'exFAT'}
        patches = [patch.object(media, 'selected_volume', return_value=self.device),
                   patch.object(media, 'writable_root', side_effect=lambda volume, device: nullcontext(volume)),
                   patch.object(media, 'pinned_boot_image', return_value=(len(self.payload),sha(self.payload)))]
        self.calls = [p.start() for p in patches]
        for p in patches:
            self.addCleanup(p.stop)

    def install(self, profile='combined', sources=None, progress=None):
        return media.install_boot_profile(profile, self.images if sources is None else sources,
                                          self.volume, self.device['id'], progress)

    def test_all_three_profiles_keep_unrelated_content_and_update_independently(self):
        for profile, sources in [('inta',self.images[:1]),('hiren',self.images[1:]),('combined',self.images)]:
            result = self.install(profile, sources)
            self.assertEqual(result['images'],[p.name for p in sources])
            for source in sources:
                self.assertEqual((self.volume / source.name).read_bytes(), source.read_bytes())
        settings = json.loads(self.config.read_bytes())
        self.assertEqual(settings['theme'],{'file':'/old.txt'})
        self.assertEqual(settings['menu_alias'][0],{'image':'/other.iso','alias':'Other'})
        self.assertEqual(len(settings['menu_alias']),3)
        self.assertEqual((self.volume / 'other.iso').read_bytes(),b'preserve this unrelated image')

    def test_corrupt_second_image_and_cancellation_preserve_existing_files(self):
        old = self.volume / self.images[0].name
        old.write_bytes(b'previous copy')
        self.images[1].write_bytes(b'garbling the pinned image')
        with self.assertRaisesRegex(ValueError,'Verification failed'):
            self.install()
        def cancel(*_):
            raise ValueError('cancelled')
        with self.assertRaisesRegex(ValueError,'cancelled'):
            self.install(progress=cancel)
        self.assertEqual(old.read_bytes(),b'previous copy')
        self.assertEqual(self.config.read_bytes(),self.original)
        self.assertFalse((self.volume / '.inta-boot-profile').exists())

    def test_changed_identity_before_replacement_keeps_originals(self):
        old = self.volume / self.images[0].name
        old.write_bytes(b'previous copy')
        self.calls[0].side_effect = [self.device, ValueError('replugged')]
        with self.assertRaisesRegex(ValueError,'replugged'):
            self.install()
        self.assertEqual(old.read_bytes(),b'previous copy')
        self.assertEqual(self.config.read_bytes(),self.original)

    def test_wrong_profile_and_insufficient_space_leave_volume_untouched(self):
        with self.assertRaisesRegex(ValueError,'Select exactly'):
            self.install('hiren')
        with patch.object(media.shutil, 'disk_usage', return_value=Mock(free=0)):
            with self.assertRaisesRegex(ValueError,'insufficient space'):
                self.install()
        self.assertFalse((self.volume / '.inta-boot-profile').exists())

    def test_failed_second_replacement_restores_both_prior_images(self):
        prior = {self.volume / source.name: source.name.encode() for source in self.images}
        for target, content in prior.items():
            target.write_bytes(content)
        replace = Path.replace

        def fail_second_iso(path, target):
            if path.name == media.HIREN_ISO and path.parent.name == '.inta-boot-profile':
                raise OSError('simulated interrupted replacement')
            return replace(path, target)

        with patch.object(Path, 'replace', fail_second_iso):
            with self.assertRaisesRegex(OSError,'interrupted replacement'):
                self.install()
        for target, content in prior.items():
            self.assertEqual(target.read_bytes(),content)
        self.assertEqual(self.config.read_bytes(),self.original)
        self.assertFalse((self.volume / '.inta-boot-profile').exists())


if __name__ == "__main__":
    unittest.main(argv=[sys.argv[0], *remaining_args])
