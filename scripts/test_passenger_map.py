"""Offline integration checks against a copy of the checked-in release."""

import io
import json
import shutil
import tempfile
import unittest
from contextlib import redirect_stdout
from hashlib import sha256
from pathlib import Path
from unittest.mock import patch

import passenger_map as pm


class SnapshotTest(unittest.TestCase):
    def test_filters(self):
        for name in (
            "Pokémon Pop-up Store",
            "Popup",
            "Seasonal stall",
            "Pokémon Photo Spots",
        ):
            self.assertTrue(pm.indoor.seasonal("shop.retail", name))
        self.assertTrue(pm.indoor.seasonal("campaign.event", "Meet Pikachu"))
        for name in ("Pokémon Center SINGAPORE", "PUTIEN (Temporarily Closed)"):
            self.assertFalse(pm.indoor.seasonal("shop.food", name))

    def test_refresh(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            lock = json.loads(pm.LOCK.read_bytes())
            version = lock["version"]
            folder = shutil.copytree(pm.MAP / version, root / version)
            shutil.copy(pm.LOCK, root / "current.json")
            shutil.copy(pm.FLOORS, root / "floors.json")
            with patch.multiple(
                pm,
                MAP=root,
                LOCK=root / "current.json",
                INDEX=root / "places.jsonl",
                FLOORS=root / "floors.json",
            ):

                def run(*args):
                    with (
                        patch("sys.argv", ["passenger_map.py", *args]),
                        redirect_stdout(io.StringIO()) as report,
                    ):
                        pm.main()
                    return report.getvalue()

                original = json.loads(pm.FLOORS.read_bytes())
                current = json.loads(pm.FLOORS.read_bytes())
                places = current["t2.l2"]["places"]
                shop = next(p for p in places if p[0] == "retail")
                shop[1] = "Old name"
                places.append(["food", "Closed restaurant", 0, 0])
                places.append(["poi", "Local detail", 1, 2])
                pm.FLOORS.write_text(pm.encode(current))
                report = run("diff")
                self.assertIn("Old name", report)
                self.assertIn("Closed restaurant", report)
                self.assertEqual(json.loads(pm.FLOORS.read_bytes()), current)
                run("apply")
                original["t2.l2"]["places"].append(["poi", "Local detail", 1, 2])
                self.assertEqual(json.loads(pm.FLOORS.read_bytes()), original)
                files = [pm.FLOORS, pm.LOCK, pm.INDEX]
                expected = [p.read_bytes() for p in files]
                run("apply")
                run("verify")
                self.assertEqual([p.read_bytes() for p in files], expected)
                # A new release that renames one tenant without changing its ID.
                other = "99.0.0"
                candidate = shutil.copytree(folder, root / other)
                manifest = json.loads((candidate / "manifest.json").read_bytes())
                manifest["version"] = other
                name = next(
                    p[1]
                    for p in original["t2.l2"]["places"]
                    if p[0] == "retail" and p[1].isascii() and len(p[1]) > 5
                )
                renamed = "X" * len(name)
                for tile in candidate.glob("*.pbf"):
                    data = tile.read_bytes().replace(name.encode(), renamed.encode())
                    tile.write_bytes(data)
                    manifest["tiles"][tile.name] = sha256(data).hexdigest()
                (candidate / "manifest.json").write_text(pm.encode(manifest))
                report = run("diff", other)
                self.assertIn("title " + name + " -> " + renamed, report)
                self.assertEqual([p.read_bytes() for p in files], expected)
                run("apply", other)
                run("verify")
                self.assertIn(renamed, pm.FLOORS.read_text())
                run("apply", version)
                self.assertEqual([p.read_bytes() for p in files], expected)
                run("apply", "--full")
                run("verify", "--full")
                expected = [p.read_bytes() for p in files]
                tile = next(folder.glob("*.pbf"))
                tile.write_bytes(b"damaged")
                with self.assertRaisesRegex(ValueError, "Bad tile"):
                    run("apply")
                tile.unlink()
                with self.assertRaisesRegex(ValueError, "coverage"):
                    run("apply")
                self.assertEqual([p.read_bytes() for p in files], expected)


if __name__ == "__main__":
    unittest.main()
