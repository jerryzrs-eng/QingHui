"""End-to-end scaling, field layout, erasers and old-project migration on the board."""
from io import BytesIO
import json
from math import isclose
from pathlib import Path
from uuid import uuid4

from PIL import Image
from playwright.sync_api import expect, sync_playwright
from browser import launch

INDEX = Path(__file__).resolve().parents[1] / 'dist' / 'index.html'
URL = 'https://qinghui.invalid/'


def exercise(page):
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type='text/html'))
    page.set_default_timeout(6500)
    page.goto(URL)
    find, key, mouse = page.locator, page.keyboard.press, page.mouse
    expect(find('#dock')).to_be_visible()
    submit = find('dialog .primary')

    def act(cmd, scope='#dock'):
        find(f'{scope} [data-act="{cmd}"]').tap()

    def download(action):
        with page.expect_download() as event:
            action()
        data = event.value.path().read_bytes()
        event.value.delete()
        return data

    def save():
        return json.loads(download(lambda: key('Control+s')))

    def load(objects):
        doc = dict(original, boards=[dict(original['boards'][0], objects=objects)])
        find('#file').set_input_files({
            'name': 'physics.qinghui', 'mimeType': 'application/json', 'buffer': json.dumps(doc).encode()})
        submit.click()
        expect(submit).to_be_hidden()

    def items():
        return save()['boards'][0]['objects']

    def png():
        key('Control+e')
        page.check('#alpha')
        return Image.open(BytesIO(download(submit.click))).convert('RGBA')

    def trace(start, end):
        mouse.move(*start)
        mouse.down()
        mouse.move(*end, steps=7)
        mouse.up()

    def model(t, x, y, w, h, **kwargs):
        return dict(id=str(uuid4()), type=t, x=x, y=y, w=w, h=h, angle=0, opacity=100,
                    fill='none', stroke='#ffffff', sw=3, dash='solid', groups=[], **kwargs)

    original = save()
    act('more')
    find('.shape-categories').get_by_text('物理', exact=True).tap()
    types = find('.physics button').evaluate_all("els => els.map(el => el.dataset.act.split(':')[1])")
    assert len(set(types)) == 61
    key('Escape')
    old = [model(t, 15 + (i % 10)*124, 15 + (i // 10)*99, 110, 84) for i, t in enumerate(types)]
    old[types.index('phySpring')].update(coils=14, locked=True, angle=10)
    old[types.index('phyRheostat')].update(slider=65)
    old[types.index('phyUniformField')].update(density=8)
    old[types.index('phyMagneticOut')].update(rows=6)
    old.append(model('arrow', 80, 640, 180, 10, force='G', components=True))
    load(old)
    upgraded = items()
    assert len(upgraded) == len(old)
    assert upgraded[-1] == old[-1]
    for source, obj in zip(old, upgraded):
        assert source['id'] == obj['id']
        for k in ('coils', 'slider', 'rows', 'density', 'angle', 'locked'):
            if k in source:
                assert obj[k] == source[k]
        if obj['type'] in ('phyBall', 'phyPositive', 'phyCircularField', 'phyWavefront', 'phyRadialOut'):
            assert obj['w'] == obj['h']
        if obj['type'] == 'phyAmmeter':
            assert isclose(obj['w'] * .56, obj['h'])
    load(upgraded)
    assert items() == upgraded
    image = png()
    for i in range(len(types)):
        x, y = 15 + (i % 10)*124, 15 + (i // 10)*99
        assert image.crop((x, y, x+110, y+84)).getbbox(), types[i]
    print('PASS 61 physics templates, live upgrade, parameters, force tool, re-open and PNG render')

    # Sample the alpha profile of the central arrowhead across two fields.
    # The tip sits at 62% of each line's length in the preset.
    load([model('phyUniformField', 80, 160, 300, 200)])
    def arrow_at(x):
        im = png()
        return im.crop((x-16, 250, x+2, 270)).getchannel('A').tobytes()

    tip = arrow_at(266)
    assert max(tip[:18*7]) > 100
    key('v')
    mouse.click(166, 260)
    trace((380, 260), (680, 260))
    wide, = items()
    assert (wide['w'], wide['h'], wide['density']) == (600, 200, 5), wide
    assert arrow_at(452) == tip
    act('modelPanel', '#quickBar')
    find('[data-model="auto"]').tap()
    find('[data-close]').tap()
    trace((380, 360), (380, 560))
    high, = items()
    assert (high['w'], high['h'], high['density']) == (600, 400, 10), high
    trace((680, 560), (850, 585))
    scaled, = items()
    assert scaled['w'] > 680 and isclose(scaled['w']/scaled['h'], 1.5)
    assert scaled['physics'] == high['physics']
    key('Control+z')
    assert items() == [high]
    load([high])
    assert items() == [high]
    print('PASS field width/height handles, invariant arrowhead pixels, auto count and uniform resizing')

    load([model('phyMagneticOut', 80, 140, 600, 180, rows=3)])
    im = png()
    x, y, r, b = im.crop((80, 140, 280, 200)).getbbox()
    assert r-x == b-y and r-x > 15, (x, y, r, b)
    key('v')
    mouse.click(180, 170)
    act('modelPanel', '#quickBar')
    find('[data-row=cols] [data-step="1"]').tap()
    find('[data-close]').tap()
    obj, = items()
    assert (obj['physics']['rows'], obj['physics']['cols']) == (3, 4)
    print('PASS wide magnetic region has circular markers and independent column count')

    load([model('phyBall', 250, 200, 100, 100), model('rect', 440, 200, 160, 50)])
    key('v')
    key('Control+a')
    key('Control+g')
    trace((600, 300), (885, 335))
    ball, rect = items()
    assert ball['w'] > 150 and isclose(ball['w'], ball['h']), ball
    assert isclose(rect['w']/rect['h'], 3.2)
    assert isclose(rect['x']-ball['x'], 1.9*ball['w'])
    print('PASS mixed group preserves geometry and spacing with no Shift key')

    load([model('phyPendulum', 360, 180, 130, 200)])
    base, = items()
    key('p')
    trace((390, 270), (530, 270))
    key('e')
    trace((437, 245), (437, 290))
    a, ink = items()
    assert a == base and ink.get('cuts')
    act('tool:eraser')
    act('eraseMode:object', '#menu')
    mouse.click(406, 180)
    assert items() == [ink]
    key('Control+z')
    assert items() == [a, ink]
    print('PASS pixel eraser protects model, object eraser removes model and undo restores it')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        page = browser.new_page(viewport={'width': 1280, 'height': 720}, has_touch=True, reduced_motion='reduce')
        errors = []
        page.on('pageerror', lambda e: errors.append(e.stack))
        exercise(page)
        assert not errors, errors
