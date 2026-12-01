"""Validate the static INTA customer preferences without writing service data."""
import argparse
import functools, http.server, pathlib, threading
from playwright.sync_api import sync_playwright, expect
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--site',type=pathlib.Path,default=pathlib.Path('dist/client'))
parser.add_argument('--browser',type=pathlib.Path)
args=parser.parse_args()
assert (args.site/'index.html').is_file(), 'Build the customer client before running this check'
class FixtureHandler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*_): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(FixtureHandler,directory=args.site.resolve()))
threading.Thread(target=srv.serve_forever,daemon=True).start()
origin=f'http://127.0.0.1:{srv.server_port}'
def one(page,id): return page.locator('#'+id)
def settings(page):
 page.locator('header .settings-open').first.click()
 return one(page,'settings-dialog')
with sync_playwright() as p:
 b=p.chromium.launch(headless=True,executable_path=args.browser)
 for w,h in [(390,844),(1366,900)]:
  c=b.new_context(viewport={'width':w,'height':h},reduced_motion='reduce',color_scheme='dark',is_mobile=w<500,has_touch=w<500)
  bad=[]
  def guard(r):
   if not r.request.url.startswith(origin+'/') or r.request.method!='GET': bad.append(r.request.url);r.abort()
   else:r.continue_()
  c.route('**/*',guard)
  a,z=c.new_page(),c.new_page()
  for x in (a,z):
   x.on('pageerror',lambda e:bad.append(str(e)))
   x.goto(origin+'/')
  da=settings(a)
  one(a,'character-setting').select_option('Merlin')
  dz=settings(z)
  one(z,'background-setting').select_option('hills')
  dz.get_by_role('button', name='Save my preferences').click()
  expect(one(a,'background-setting')).to_have_value('hills')
  expect(one(a,'character-setting')).to_have_value('Merlin',timeout=1000)
  a.keyboard.press('Escape')
  expect(da).not_to_be_visible()
  expect(a.locator('html')).to_have_attribute('data-background','hills')
  expect(a.locator('html')).not_to_have_attribute('data-theme','dark')
  da=settings(a)
  one(a,'character-setting').select_option('Merlin')
  dz=settings(z)
  one(z,'background-setting').select_option('off')
  dz.get_by_role('button',name='Save my preferences').click()
  da.get_by_role('button',name='Save my preferences').click()
  expect(a.locator('html')).to_have_attribute('data-background','off')
  expect(a.locator('.inta-companion')).to_have_attribute('data-character','merlin')
  expect(z.locator('.inta-companion')).to_have_attribute('data-character','merlin')
  # A real local ACS import is still present after preview or cancellation.
  acs=a.locator('.inta-companion input[type=file][accept=".acs"]')
  acs.set_input_files(args.site/'assets/mascots/dot/source.acs')
  expect(a.locator('.inta-companion')).to_have_attribute('data-imported','true',timeout=10000)
  da=settings(a)
  one(a,'character-setting').select_option('Clippy')
  expect(a.locator('.inta-companion')).to_have_attribute('data-imported','true')
  da.get_by_role('button',name='Cancel').click()
  expect(a.locator('.inta-companion')).to_have_attribute('data-imported','true')
  da=settings(a)
  one(a,'character-setting').select_option('Clippy')
  da.get_by_role('button',name='Save my preferences').click()
  expect(a.locator('.inta-companion')).to_have_attribute('data-character','clippy')
  expect(a.locator('.inta-companion')).to_have_attribute('data-imported','false')
  expect(z.locator('.inta-companion')).to_have_attribute('data-character','clippy')
  a.evaluate("() => {location.hash='arcade'}")
  expect(one(a,'view-arcade')).to_be_visible()
  settings(a)
  a.locator('[name=games]').uncheck()
  a.keyboard.press('Escape')
  expect(one(a,'view-arcade')).to_be_visible()
  assert a.evaluate('location.hash')=='#arcade'
  # A failed write remains local and must not report success or modify peer bytes.
  key='inta.customer.preferences.v1'
  durable=a.evaluate('k=>localStorage.getItem(k)',key)
  a.evaluate("""() => {
    const set=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v){
      if(k==='inta.customer.preferences.v1')throw Error('fixture quota');
      return set.call(this,k,v);
    };
  }""")
  da=settings(a)
  one(a,'character-setting').select_option('Merlin')
  da.get_by_role('button',name='Save my preferences').click()
  expect(one(a,'toast')).to_contain_text('could not save')
  expect(a.locator('html')).not_to_have_attribute('data-theme','dark')
  assert a.evaluate('k=>localStorage.getItem(k)',key)==durable
  expect(a.locator('.inta-companion')).to_have_attribute('data-character','merlin')
  expect(z.locator('.inta-companion')).to_have_attribute('data-character','clippy')
  assert not bad,bad
  c.close()
  print(f'{w}×{h}: peer changes, unsaved previews, cancel and save stay distinct; no outside requests.')

srv.shutdown()
