"""Migrate an editable circuit between two isolated local profiles."""
from base64 import b64encode
from copy import deepcopy
from io import BytesIO
import json
from uuid import uuid4
from PIL import Image
from playwright.sync_api import expect, sync_playwright
from browser import launch
from long_class import INDEX, URL, document, save


def circuit():
    doc = document(0, 'dense')
    img = BytesIO()
    Image.new('RGB', (120, 60), '#ffce48').save(img, 'PNG')
    src = str(uuid4())
    doc['assets'][src] = 'data:image/png;base64,' + b64encode(img.getvalue()).decode()
    group = str(uuid4())

    def obj(kind, x, y, w, h, **options):
        return dict(id=str(uuid4()), type=kind, angle=0, opacity=100, fill='none', dash='solid',
                    stroke='#ffffff', sw=4, groups=[], x=x, y=y, w=w, h=h) | options

    left = obj('phyResistor', 280, 200, 140, 46, groups=[group])
    right = obj('phyBulb', 630, 184, 140, 78, groups=[group])
    wire = obj('line', 420, 223, 210, .01, startLink=dict(id=left['id'], site='e'),
               endLink=dict(id=right['id'], site='w'))
    unselected = obj('rect', 130, 190, 90, 66, locked=True)
    lead = obj('line', 220, 223, 60, .01, startLink=dict(id=unselected['id'], site='e'),
               endLink=dict(id=left['id'], site='w'))
    picture = obj('image', 280, 310, 120, 60, src=src, flipX=True, crop=dict(x=.1, y=.1, w=.8, h=.8))
    doc['boards'][0]['objects'] = [left, right, wire, lead, picture, unselected]
    return doc


def attach(page, errors):
    page.on('pageerror', lambda e: errors.append(e.stack))
    page.set_default_timeout(7500)
    page.route(URL, lambda route: route.fulfill(path=INDEX, content_type='text/html'))
    page.goto(URL)
    expect(page.locator('#dock')).to_be_visible()


def library(page, editor=False):
    page.locator('header [data-act=file]' if editor else '#dock [data-act=boardMenu]').tap()
    page.locator('#menu [data-act=materials]').tap()
    expect(page.locator('[data-material=export]')).to_be_visible()


def export(page, action='export'):
    with page.expect_download() as event:
        page.locator(f'[data-material={action}]').tap()
    assert event.value.suggested_filename.endswith('.qhlib')
    body = json.loads(event.value.path().read_bytes())
    event.value.delete()
    return body


def collect(page):
    doc = circuit()
    find = page.locator
    page.locator('#file').set_input_files(dict(name='电路.qinghui', mimeType='application/json',
                                               buffer=json.dumps(doc).encode()))
    find('dialog .primary').tap()
    expect(find('dialog')).to_be_hidden()
    page.keyboard.press('Control+a')
    prior = save(page)
    find('#quickBar [data-act="materials:save"]').tap()
    find('[name=materialName]').fill('电阻和小灯泡')
    find('[name=materialCategory]').fill('电学')
    expect(find('.material-preview canvas')).to_be_visible()
    find('[data-material=apply]').tap()
    expect(find('dialog')).to_be_hidden()
    assert save(page) == prior
    page.reload()
    library(page)
    expect(find('.material-item')).to_have_count(1)
    expect(find('.material-preview canvas')).to_be_visible()
    pack = export(page)
    assert pack['format'] == 'qinghui-materials'
    item, = pack['items']
    assert item['name'] == '电阻和小灯泡' and item['category'] == '电学'
    data = item['data']
    assert len(data['objects']) == 5 and len(data['assets']) == 1
    assert 'startLink' not in data['objects'][3] and 'endLink' in data['objects'][3]
    assert 'lesson' not in data
    print('PASS collect, preview, restart, exclude locked object, detach external endpoint and export')
    return pack


def migrate(page, pack):
    find, key = page.locator, page.keyboard.press
    library(page)
    expect(find('.material-item')).to_have_count(0)
    note = find('.materials [role=status]')

    def transfer(body):
        find('.materials [type=file]').set_input_files(dict(name='素材.qhlib', mimeType='application/octet-stream',
                                                           buffer=json.dumps(body).encode()))

    broken = deepcopy(pack)
    broken['items'].append(deepcopy(broken['items'][0]))
    broken['items'][1]['data']['objects'][2]['startLink']['id'] = str(uuid4())
    transfer(broken)
    expect(note).to_contain_text('目标无效')
    expect(find('.material-item')).to_have_count(0)
    broken = deepcopy(pack)
    assets = broken['items'][0]['data']['assets']
    src, = assets
    assets[src] = assets[src].split(',')[0] + ',' + assets[src].split(',')[1][:24]
    transfer(broken)
    expect(note).to_contain_text('损坏')
    expect(find('.material-item')).to_have_count(0)
    transfer(pack)
    expect(find('.material-item')).to_have_count(1)
    transfer(pack)
    expect(note).to_contain_text('同名')
    expect(find('.material-item')).to_have_count(2)
    find('[data-material=edit]').first.tap()
    find('[name=materialName]').fill('变式 <A>')
    find('[name=materialCategory]').fill('练习')
    find('[data-material=apply]').tap()
    expect(find('.material-item')).to_have_count(1)
    expect(find('.material-label')).to_have_text('变式 <A>')
    assert export(page)['items'][0]['category'] == '练习'
    find('[data-category=""]').tap()
    find('[type=search]').fill('小灯泡')
    assert len(export(page)['items']) == 1
    find('[type=search]').fill('')
    find('[data-material=edit]').first.tap()
    assert len(export(page, 'exportItem')['items']) == 1
    find('[data-material=remove]').tap()
    find('[data-material=back]').tap()
    expect(find('.material-item')).to_have_count(2)
    find('[data-material=edit]').first.tap()
    find('[data-material=remove]').tap()
    find('[data-material=delete]').tap()
    expect(find('.material-item')).to_have_count(1)
    print('PASS malformed transfers rejected atomically, safe collisions, category, search and delete')
    find('[data-material=insert]').tap()
    expect(find('dialog')).to_be_hidden()
    pasted = save(page)
    left, right, wire, lead, photo = pasted['boards'][0]['objects']
    assert wire['startLink']['id'] == left['id'] and wire['endLink']['id'] == right['id']
    assert lead['endLink']['id'] == left['id']
    assert left['groups'] == right['groups'] and len(left['groups']) == 2
    assert len(wire['groups']) == 1 and wire['groups'][0] == left['groups'][0]
    assert photo['crop']['w'] == .8 and photo['flipX'] and photo['src'] in pasted['assets']
    key('Control+z')
    assert save(page)['boards'][0]['objects'] == []
    key('Control+y')
    assert save(page) == pasted
    key('F11')
    library(page, True)
    find('[data-material=insert]').tap()
    expect(find('dialog')).to_be_hidden()
    again = save(page)
    objects = again['boards'][0]['objects']
    assert len(objects) == 10 and len(again['assets']) == 1
    assert len({o['id'] for o in objects}) == 10
    assert objects[7]['startLink']['id'] == objects[5]['id'] != left['id']
    assert objects[5]['groups'][0] != left['groups'][0]
    key('Control+Shift+g')
    assert not save(page)['boards'][0]['objects'][7]['groups']
    print('PASS editable nested groups, new IDs, preserved links, raster reuse, both layouts and undo/redo')
    library(page, True)
    batch = deepcopy(pack)
    batch['items'] *= 40
    transfer(batch)
    expect(find('.material-item')).to_have_count(41)
    expect(find('.material-preview canvas').first).to_be_visible()
    assert find('.material-preview canvas').count() < 25
    find('.materials-grid').evaluate('el => el.scrollTop = el.scrollHeight')
    expect(find('.material-preview').last.locator('canvas')).to_be_visible()
    expect(find('.material-preview').first.locator('canvas')).to_have_count(0)
    key('Escape')
    expect(find('.material-preview canvas')).to_have_count(0)
    library(page, True)
    batch['items'] *= 4
    transfer(batch)
    expect(note).to_contain_text('正在检查')
    key('Escape')
    expect(find('dialog')).to_be_hidden()
    library(page, True)
    expect(find('.material-item')).to_have_count(41)
    key('Escape')
    print('PASS visible-only preview buffers, cleanup and cancellation before any writes')


if __name__ == '__main__':
    with sync_playwright() as pw, launch(pw) as browser:
        errors = []
        data = None
        for run in [collect, migrate]:
            page = browser.new_page(viewport={'width': 1280, 'height': 720}, has_touch=True, device_scale_factor=1.5)
            attach(page, errors)
            if run is collect:
                data = run(page)
            else:
                run(page, data)
            page.close()
        assert not errors, errors
