"""Expand the shared site shell with public symbols from the locked Blood CLI."""
from html import escape
import re
from pathlib import Path
import json
import subprocess
import argparse


def blood(*args):
    return json.loads(subprocess.check_output(['blood', '--json', *args]))


def check_docs(items, fields):
    missing = []
    for item in items:
        name = item['name']
        if not (item.get('doc') or '').strip():
            missing.append(f"{item['file']}: {name}")
        for field in fields.get(name, []):
            if not (field.get('doc') or '').strip():
                missing.append(f"{item['file']}: {name}.{field['name']}")
    if missing:
        raise SystemExit("Missing /// documentation:\n" + "\n".join(missing))
    print(f"API docs: {len(items)} declarations, {sum(map(len, fields.values()))} members")


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--check', action='store_true', help='Check public docs without generating HTML')
args = parser.parse_args()
files = sorted(f for pkg in Path('packages').iterdir() for f in pkg.rglob('*.blood')
               if f.is_file() and 'perf' not in f.parts and not f.name.endswith('_tests.blood'))
api = [x for x in blood('map', *files) if x['sig'].startswith('pub ')]
if not api:
    raise SystemExit('Incomplete public API metadata from Blood')
shown = blood('show', '--sig', '--docs', *[x['name'] for x in api])['items']
details = {x['name']: x for x in shown}
if set(details) != {x['name'] for x in api}:
    raise SystemExit('Incomplete public API metadata from Blood')
for item in api:
    item['doc'] = details[item['name']].get('doc') or ''
types = [x['name'] for x in api if x['kind'] in ('struct', 'enum')]
members = {name: details[name].get('member_docs') or [] for name in types}
check_docs(api, members)
if args.check:
    raise SystemExit(0)

packages = {
    'core': 'Build a chart, compute its geometry and query the resulting Frame.',
    'export': 'Export a Frame as SVG, PNG or vector PDF for documents and static pages.',
    'gallery': 'Deterministic 38-card gallery fixtures and metadata layered on the core.',
    'web': 'Encode a Frame for Canvas 2D and connect a Wasm surface.',
    'ui': 'Draw a Frame on a Blood UI canvas.',
    'fx': 'Apply animated WebGL2 materials to chart geometry.',
}


def doc_html(text):
    text = re.sub(r'\s*\n\s*', ' ', text.strip())
    return re.sub(r'`([^`\n]+)`', r'<code>\1</code>', escape(text))


# Blood 0.0.26 reports source paths but no line numbers.
declarations = {}
for path in {item['file'] for item in api}:
    for number, line in enumerate(Path(path).read_text().splitlines(), 1):
        match = re.match(r'\s*pub\s+(?:fn|enum|const|struct)\s+([\w.]+)', line)
        if match:
            declarations[path, match[1]] = number


def linked(text, prefix):
    def link(match):
        word = match.group()
        if word in ('pub', 'fn', 'enum', 'struct', 'const', 'move', 'mut', 'needs', 'fails'):
            return f'<span class="tok-kw">{word}</span>'
        if not word[0].isupper() and not re.fullmatch(r'bool|str|[iuf]\d+', word):
            return word
        for namespace in (prefix, 'hemocharts'):
            target = namespace + '.' + word
            if target in members:
                return f'<a href="{pages[owners[target]]}#{target}">{word}</a>'
        return f'<span class="tok-type">{word}</span>'
    return re.sub(r'\b[A-Za-z_]\w*\b', link, escape(text))


def entry(item, prefix):
    name = item['name']
    label = name.removeprefix(prefix + '.')
    source = 'https://github.com/fcaravaca/hemocharts/blob/main/' + item['file']
    declaration = re.match(r'pub \w+ ([\w.]+)', item['sig'])[1].removeprefix(prefix + '.')
    line = declarations.get((item['file'], declaration))
    if line:
        source += f'#L{line}'
    yield f'<article id="{name}"><h3><a href="#{name}">{label}</a></h3>'
    yield f'<a class="source" href="{source}">Source ↗</a>'
    yield '<pre>' + linked(item['sig'], prefix) + '</pre>'
    if item.get('doc'):
        yield '<p>' + doc_html(item['doc']) + '</p>'
    for field in members.get(name, []):
        ty = ': ' + linked(field['ty'], prefix) if field.get('ty') else ''
        yield f'<div class="field"><code>{field["name"]}{ty}</code><span>{doc_html(field["doc"])}</span></div>'
    yield '</article>'



groups = {
    'core': {
        'Charts & series': 'model chart',
        'Data & validation': 'quick validation stacks',
        'Axes & scales': 'axis scales ticks',
        'Themes & patterns': 'theme halftone',
        'Statistical & financial charts': 'plots',
        'Radial charts': 'radial',
        'Comparisons & distributions': 'extra extra2',
        'Networks, hierarchies & grids': 'advanced matrix parallel relations',
        'Maps': 'geo',
        'Interaction & zoom': 'interaction viewport selection hit crosshair highlight',
        'Animation': 'animation',
        'Frame & geometry': 'layout legend paths grid',
    },
    'export': {'Chart rendering': 'render', 'Frame export': 'svg', 'PNG export': 'png', 'PDF export': 'pdf'},
    'gallery': {'Gallery fixtures': 'gallery'},
    'ui': {'Interactive windows': 'interactive', 'Canvas adapter': 'adapter', 'Drawing primitives': 'adapter_canvas'},
    'web': {'Surface lifecycle': 'bridge', 'Frame encoding': 'pack'},
    'fx': {'Materials': 'materials gpu', 'Animation': 'clock', 'Geometry & buffers': 'fx buffers',
           'Shader effects': 'aurora ember neon', 'Sanguine': 'sanguine'},
}
pages = {pkg: 'api.html' if pkg == 'core' else f'api-{pkg}.html' for pkg in packages}
owners = {x['name']: Path(x['file']).parts[1] for x in api}


def topic(pkg, item):
    name = item['name'].split('.')[1]
    if pkg == 'core':
        if name in ('MarkerStyle', 'StrokeStyle', 'FillPattern'):
            return 'Themes & patterns'
        if name in ('Axis', 'AxisType', 'TickFormat', 'AxisMap', 'scale', 'extent'):
            return 'Axes & scales'
    if item['name'].startswith('hemocharts.web.read_'):
        return 'Reading UI data'
    stem = Path(item['file']).stem
    return next((title for title, files in groups[pkg].items() if stem in files.split()), 'Other')


search = []
for item in sorted(api, key=lambda x: x['name'].lower()):
    name = item['name']
    pkg = owners[name]
    fields = ' '.join(f['name'] for f in members.get(name, []))
    search.append(f'<a href="{pages[pkg]}#{name}" data-fields="{escape(fields)}">{name}</a>')

shell = Path('examples/site/api-shell.html').read_text()
for pkg, description in packages.items():
    prefix = 'hemocharts' if pkg == 'core' else 'hemocharts.' + pkg
    tabs, index, body = [], [], []
    for key, url in pages.items():
        current = ' aria-current="page"' if key == pkg else ''
        tabs.append(f'<a href="{url}"{current}>{key.upper()}</a>')
    sections = {title: [] for title in groups[pkg]}
    for item in api:
        if owners[item['name']] == pkg:
            sections.setdefault(topic(pkg, item), []).append(item)
    for title, items in sections.items():
        if not items:
            continue
        slug = '-'.join(re.findall('[a-z]+', title.lower()))
        index.append(f'<a href="#{slug}">{escape(title)}</a>')
        body.append(f'<section id="{slug}"><h2>{escape(title)}</h2><div class="symbols">')
        items.sort(key=lambda x: x['name'].lower())
        for item in items:
            name = item['name']
            body.append(f'<a href="#{name}">{name.removeprefix(prefix + ".")}</a>')
        body.append('</div>')
        for item in items:
            body.extend(entry(item, prefix))
        body.append('</section>')
    html = shell.replace('<!--package-->', prefix).replace('<!--intro-->', description)
    for key, chunks in [('tabs', tabs), ('index', index), ('search', search), ('symbols', body)]:
        html = html.replace(f'<!--{key}-->', '\n'.join(chunks))
    ids = re.findall(r' id="([^"]+)"', html)
    expected = {name for name, owner in owners.items() if owner == pkg}
    if not expected or len(ids) != len(set(ids)) or not expected.issubset(ids):
        raise ValueError(f'Invalid API anchors for {pkg}')
    (Path('docs') / pages[pkg]).write_text(html)
