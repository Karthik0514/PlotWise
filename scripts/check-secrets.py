"""Scan files that would be published for the assignment access key (and generic secret patterns).
The key is read from the private, git-ignored transcripts and NEVER printed. Usage: python scripts/check-secrets.py [files...]"""
import json, re, sys, pathlib, subprocess
root = pathlib.Path(__file__).resolve().parent.parent
def walk(o):
    """Yield access_key values from parsed transcript JSON (tool inputs and JSON-in-string results)."""
    if isinstance(o, dict):
        for k, v in o.items():
            if k in ('access_key', 'accessKey') and isinstance(v, str) and len(v) >= 8 and ' ' not in v: yield v
            yield from walk(v)
    elif isinstance(o, list):
        for x in o: yield from walk(x)
    elif isinstance(o, str) and o.lstrip().startswith('{') and 'access' in o:
        try: yield from walk(json.loads(o))
        except Exception: pass
keys = set()
for t in (root / '.private' / 'transcripts').glob('*.jsonl'):
    for line in t.open(encoding='utf-8', errors='ignore'):
        try: keys.update(walk(json.loads(line)))
        except Exception: pass
files = sys.argv[1:] or subprocess.run(['git', 'ls-files', '--cached', '--others', '--exclude-standard'], cwd=root, capture_output=True, text=True).stdout.split('\n')
generic = re.compile(r'(ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|sk-[A-Za-z0-9]{30,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY)')
hits = 0
for f in filter(None, files):
    p = root / f
    if not p.is_file(): continue
    s = p.read_text(encoding='utf-8', errors='ignore')
    if any(k in s for k in keys): print(f'ACCESS KEY FOUND in {f}'); hits += 1
    if generic.search(s): print(f'secret-like pattern in {f}'); hits += 1
print(f'{len(keys)} access-key value(s) loaded from private transcripts; {len([f for f in files if f])} files scanned; {hits} hit(s)')
sys.exit(1 if hits or not keys else 0)
