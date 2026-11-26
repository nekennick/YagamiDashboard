import json, re
from pathlib import Path

p = Path(__file__).parent
old = json.loads((p / 'current-dashboard.json').read_text(encoding='utf-8'))
go = json.loads((p / 'current-goclaw.json').read_text(encoding='utf-8'))['branches']
customers = json.loads((p / 'current-customers.json').read_text(encoding='utf-8'))
grid = json.loads((p / 'cao-lanh.json').read_text(encoding='utf-8'))
norm = lambda s: re.sub(r'[^\w]', '', str(s or '').strip().upper())
aliases = {
    'YAGAMI TÂN HƯƠNG': 'KH000183',
    'YAGAMI MỎ CÀY NAM': 'KH000066', 'YAGAMI PHÚ HÒA': 'KH000101',
    'YAGAMI CHỢ LÁCH': 'KH000002', 'NGƯU ĐÌNH': 'KH000234',
    'YAGAMI NGÃ 6': 'KH000170', 'YAGAMI H. HỮU NGHĨA': 'KH000191',
    'YAGAMI THUẬN HÒA (PHÚ TÂM)': 'KH000206', 'YAGAMI L.HỘI THƯỢNG': 'KH000229',
    'YAGAMI TÂN THÀNH': 'KH000186', 'YAGAMI TÂN THẠNH': 'KH000188',
}
old_by_code = {b['customerCode']: b for b in old if b.get('customerCode')}
go_by_code = {b['customerCode']: b for b in go if b.get('customerCode')}
result = []
for r, row in enumerate(grid[1:], 3):
    for c, value in enumerate(row):
        name = str(value or '').strip()
        if not name or name.startswith('KHO BD'):
            continue
        codes = set()
        for b in old:
            if norm(name) in {norm(b.get('canonicalName')), norm(b.get('rawName'))} and b.get('customerCode'):
                codes.add(b['customerCode'])
        for customer in customers:
            if norm(name) == norm(customer['name']):
                codes.add(customer['code'])
        if name in aliases:
            codes = {aliases[name]}
        if len(codes) != 1:
            print('UNRESOLVED', name, sorted(codes))
            continue
        code = next(iter(codes))
        result.append({'name': name, 'code': code, 'day': grid[0][c], 'cell': f'{chr(66+c)}{r}', 'dashboard': old_by_code.get(code), 'goclaw': go_by_code.get(code)})

for label, field in [('DASHBOARD', 'dashboard'), ('GOCLAW', 'goclaw')]:
    print('\n' + label)
    for x in result:
        b = x[field]
        if not b:
            print('NEW', x['name'], x['code'], x['day'])
        elif (b.get('day'), b.get('warehouse'), b.get('status')) != (x['day'], 'CAO_LANH', 'ACTIVE'):
            print('CHANGE', x['name'], x['code'], (b.get('warehouse'), b.get('day'), b.get('status')), '=>', x['day'])
    seen = {x['code'] for x in result}
    baseline = old if field == 'dashboard' else go
    print('ABSENT FROM NEW', [(b['canonicalName'], b.get('customerCode'), b.get('day')) for b in baseline if b.get('warehouse') == 'CAO_LANH' and b.get('status') == 'ACTIVE' and b.get('day') and b.get('customerCode') not in seen])
print('TOTAL', len(result), 'UNIQUE', len({x['code'] for x in result}))
(p / 'proposed-comparison.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
