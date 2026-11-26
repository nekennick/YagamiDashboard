import hashlib
import json
import os
import shutil
import sys
from pathlib import Path

package = Path(sys.argv[2] if len(sys.argv) > 2 else '/tmp/delivery-schedule-new')
kind = sys.argv[1]
manifest = json.loads((package / 'install-manifest.json').read_text())
items = manifest[kind]
for item in items:
    target = Path(item['target'])
    current = hashlib.sha256(target.read_bytes()).hexdigest() if target.exists() else None
    if current != item['before']:
        raise RuntimeError(f'Concurrent change detected: {target}')
for item in items:
    source = package / item['source']
    assert hashlib.sha256(source.read_bytes()).hexdigest() == item['after']
    target = Path(item['target'])
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_name(target.name + '.delivery-update.tmp')
    shutil.copyfile(source, temporary)
    if target.exists():
        original_stat = target.stat()
        os.chmod(temporary, original_stat.st_mode)
        os.chown(temporary, original_stat.st_uid, original_stat.st_gid)
    os.replace(temporary, target)
print(f'Installed {len(items)} verified {kind} files atomically.')
