"""Prove existing homepage and dialog controls win at formerly covered points."""
import argparse
from playwright.sync_api import expect, sync_playwright

def settle(page):
    page.evaluate('''() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))''')

def center(node):
    pt=node.bounding_box()
    assert pt
    return (pt['x'] + pt['width']/2, pt['y'] + pt['height']/2)

def place_as(node, xy, width=116, height=44):
    node.evaluate('''(node, [x,y,w,h])=>{
      const dialog=node.closest('dialog');
      if(dialog)Object.assign(dialog.style,{position:'fixed',inset:'0',margin:'0',width:'100vw',maxWidth:'none',height:'100dvh',maxHeight:'none'});
      const form=node.form;if(form?.id)node.setAttribute("form",form.id);
      if(!dialog)document.body.append(node);
      const place=()=>Object.assign(node.style,{position:'fixed',zIndex:'79',margin:'0',right:'auto',bottom:'auto',
        boxSizing:'border-box',left:x-w/2+'px',top:y-h/2+'px',width:w+'px',height:h+'px'});
      place();
      window.dispatchEvent(new Event('resize'));
    }''', [*xy,width,height])

def hit(node, page):
    return node.evaluate('''node=>{const r=node.getBoundingClientRect();return node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}''')

def interact(page, at, mobile):
    x,y=at
    if mobile:
        page.touchscreen.tap(x,y)
    else:
        page.mouse.move(x-23,y)
        page.mouse.move(x,y,steps=6)
        page.mouse.click(x,y)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('url');p.add_argument('--browser');a=p.parse_args()
    with sync_playwright() as p:
      browser=p.chromium.launch(executable_path=a.browser)
      for size,mobile in [((1366,900),False),((390,844),True)]:
        page=browser.new_page(viewport=dict(zip(('width','height'),size)),has_touch=mobile,is_mobile=mobile,reduced_motion='reduce')
        page.set_default_timeout(5000)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(a.url)
        actor=page.locator('.companion-actor')
        expect(actor).to_have_attribute('data-frame-visible','true')
        actor.click()
        bubble=page.locator('.companion-bubble')
        expect(bubble).to_be_visible()
        at=center(bubble)
        field=page.locator('#home-problem-text')
        place_as(field,at)
        settle(page)
        assert hit(field,page),f'Homepage field is covered {size}'
        interact(page,at,mobile)
        expect(field).to_be_focused()
        field.fill('My printer is offline')
        proceed=page.locator('#home-problem button[type=submit], button[form=home-problem]')
        at=center(actor)
        place_as(proceed,at)
        settle(page)
        assert hit(proceed,page),f'Homepage submit is covered {size}'
        interact(page,at,mobile)
        dialog=page.locator('#help-dialog')
        expect(dialog).to_be_visible()
        issue=dialog.locator('#help-issue')
        at=center(actor)
        place_as(issue,at)
        settle(page)
        assert hit(issue,page),f'Dialog input is covered {size}'
        interact(page,at,mobile)
        expect(issue).to_be_focused()
        issue.fill('Chrome fake virus notifications on Windows 11')
        expect(bubble.locator('.companion-message')).to_contain_text('Avoid the warning')
        expect(issue).to_be_focused()
        expect(bubble).to_be_visible()
        at=center(bubble)
        close=dialog.get_by_role('button',name='Close guided help')
        place_as(close,at)
        settle(page)
        assert hit(close,page),f'Dialog close is covered {size}'
        assert issue.evaluate("node=>node===document.activeElement")
        interact(page,at,mobile)
        expect(dialog).to_be_hidden()
        expect(actor).to_be_visible()
        actor.press('Shift+F10')
        menu=page.get_by_role('menu',name='Companion shortcuts')
        expect(menu).to_be_visible()
        menu.locator('[role=menuitem]').first.press('Escape')
        expect(menu).to_be_hidden()
        assert not errors,errors
        print(f'PASS {size}: first-tap/first-click real field & button at mascot/bubble positions, focus and companion keyboard shortcuts')
        page.close()
      browser.close()

if __name__=='__main__':main()

