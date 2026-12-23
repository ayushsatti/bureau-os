#!/usr/bin/env python3
"""Search the example library.

Usage examples:
  python3 scripts/find_examples.py --file linkedin --hook contrarian --limit 10
  python3 scripts/find_examples.py --text "pricing" --annotated
  python3 scripts/find_examples.py --format short_script --niche fitness
  python3 scripts/find_examples.py --stats
"""
import argparse, glob, json, os, collections
HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'references', 'examples')

def load(names):
    for path in sorted(glob.glob(os.path.join(HERE, '*.jsonl'))):
        name = os.path.basename(path)[:-6]
        if names and not any(n in name for n in names):
            continue
        with open(path, encoding='utf-8') as f:
            for line in f:
                if line.strip():
                    yield json.loads(line)

def num(v):
    try: return float(v)
    except Exception: return 0.0

def main():
    p = argparse.ArgumentParser()
    p.add_argument('--file', nargs='*', help='library file name(s), e.g. linkedin x-tweets short-video')
    p.add_argument('--hook', help='hook_type, e.g. contrarian, story_open, curiosity_gap')
    p.add_argument('--format', help='format, e.g. tweet, thread, linkedin_post, short_script, headline')
    p.add_argument('--platform')
    p.add_argument('--niche')
    p.add_argument('--text', help='keyword in text, author or techniques')
    p.add_argument('--annotated', action='store_true', help='only records with why_it_works')
    p.add_argument('--limit', type=int, default=15)
    p.add_argument('--stats', action='store_true')
    a = p.parse_args()
    rows = list(load(a.file))
    if a.stats:
        c = collections.Counter((r.get('platform'), r.get('hook_type')) for r in rows)
        print(len(rows), 'records'); [print(k, v) for k, v in c.most_common(40)]; return
    def ok(r):
        if a.hook and r.get('hook_type') != a.hook: return False
        if a.format and r.get('format') != a.format: return False
        if a.platform and r.get('platform') != a.platform: return False
        if a.niche and a.niche.lower() not in (r.get('niche') or '').lower(): return False
        if a.annotated and not r.get('why_it_works'): return False
        if a.text:
            blob = ' '.join([r.get('text') or '', r.get('author') or '', r.get('handle') or '', ' '.join(r.get('techniques') or [])]).lower()
            if a.text.lower() not in blob: return False
        return True
    hits = [r for r in rows if ok(r)]
    hits.sort(key=lambda r: (bool(r.get('why_it_works')), sum(num((r.get('metrics') or {}).get(k)) for k in ('likes', 'reposts', 'comments', 'views'))), reverse=True)
    print(f'{len(hits)} matches, showing {min(a.limit, len(hits))}\n')
    for r in hits[:a.limit]:
        print(f"[{r['id']}] {r.get('author') or r.get('handle') or ''} | {r.get('format')} | {r.get('hook_type')}")
        print('  ' + (r.get('text') or '').strip().replace('\n', '\n  ')[:900])
        if r.get('structure'): print('  structure:', r['structure'])
        if r.get('why_it_works'): print('  why:', r['why_it_works'])
        print('  source:', r.get('source_url')); print()

if __name__ == '__main__':
    main()
