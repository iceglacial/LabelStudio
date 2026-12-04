import csv
import re
import sys
from decimal import Decimal

source, destination, audit_path = sys.argv[1:]
fields = ['code', 'sourceCode', 'sku', 'barcode', 'name', 'brand', 'category', 'net', 'bestBefore', 'showNetBb', 'ingredients', 'allergy', 'servingSizeG', 'energyKj', 'proteinG', 'totalFatG', 'saturatedFatG', 'carbsG', 'sugarsG', 'sodiumMg']
nutrition_fields = fields[-7:]
issues = []
with open(source, encoding='utf-8-sig', newline='') as src:
    rows = list(csv.DictReader(src))

with open(destination, 'w', encoding='utf-8-sig', newline='') as out:
    writer = csv.DictWriter(out, fieldnames=fields)
    writer.writeheader()
    for row_number, row in enumerate(rows, 2):
        values = row['nutrition'].splitlines()
        if len(values) > 7:
            issues.append((row_number, row['name'], 'extra nutrition values omitted per instruction', ' | '.join(values[7:])))
        converted = {key: row.get(key, '') for key in fields}
        converted.update(code='', sourceCode=row.get('code', ''), category='Uncategorised', showNetBb='false', servingSizeG='', sku='', barcode='')
        for index, key in enumerate(nutrition_fields):
            raw = values[index].strip() if index < len(values) else ''
            match = re.fullmatch(r'\s*(<)?\s*(\d+(?:\.\d+)?)\s*(kj|mg|g)\s*', raw, re.I)
            expected = 'kj' if index == 0 else 'mg' if index == 6 else 'g'
            if not match or (match[3].lower() != expected and not (index == 6 and match[3].lower() == 'g')):
                issues.append((row_number, row['name'], f'{key}: requires review', raw))
                converted[key] = ''
                continue
            number = Decimal(match[2]) * (1000 if index == 6 and match[3].lower() == 'g' else 1)
            converted[key] = (match[1] or '') + format(number, 'f')
        writer.writerow(converted)

with open(audit_path, 'w', encoding='utf-8-sig', newline='') as out:
    writer = csv.writer(out)
    writer.writerow(['source_row', 'name', 'issue', 'original_value'])
    writer.writerows(issues)
print(f'Converted {len(rows)} products; {len(issues)} items require review.')
