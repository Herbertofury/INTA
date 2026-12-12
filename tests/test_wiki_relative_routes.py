"""Keep equivalent Markdown links subject to the same INTA Wiki checks."""
import importlib.util
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location('wiki_route_check', ROOT / 'scripts/check-wiki.py')
CHECK = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(CHECK)


def errors(link):
    pages = {'wiki/Home.md': '## Welcome\n', 'wiki/Example-Guide.md': '## Next step\n',
             'wiki/Fixture.md': f'[Read the guide]({link})\n'}
    return CHECK.inspect(pages, {}, [])['errors']


class RelativeWikiRoutes(unittest.TestCase):
    def test_dot_relative_and_root_relative_missing_page_are_checked(self):
        for url in ('./Absent-Guide', '/Herbertofury/INTA/wiki/Absent-Guide'):
            with self.subTest(url=url):
                self.assertEqual(errors(url), ['Fixture: missing Wiki page Absent-Guide'])

    def test_equivalent_paths_check_existing_page_and_its_fragment(self):
        for url in ('Example-Guide.md', './Example-Guide.md', '/herbertofury/inta/wiki/Example-Guide',
                    'https://github.com/Herbertofury/INTA/wiki/Example-Guide'):
            with self.subTest(url=url):
                self.assertEqual(errors(url+'#next-step'), [])
                self.assertEqual(errors(url+'#wrong'), ['Fixture: missing anchor Example-Guide#wrong'])
        self.assertEqual(errors('https://github.com/Herbertofury/INTA/wiki/#welcome'), [])

    def test_other_repository_paths_are_not_wiki_pages(self):
        for url in ('https://github.com/Herbertofury/INTA/wiki-assets',
                    'https://github.com/Herbertofury/INTA/wiki-images/cover.png',
                    'https://github.com/other/INTA/wiki/Absent-Guide',
                    '../issues/6', 'https://example.com/Example-Guide#wrong'):
            with self.subTest(url=url):
                self.assertEqual(errors(url), [])


if __name__ == '__main__':
    unittest.main()
