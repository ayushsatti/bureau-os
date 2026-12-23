# Content creation

[SKILL.md](SKILL.md) contains the workflow. The [format guide](references/INDEX.md) covers all 11 collections and explains how the counts were calculated. The 22 worked examples are original illustrations. The underlying posts and excerpts are excluded.

To add your own material, put UTF-8 JSONL files under references/examples. Use one JSON object per line with a unique id, platform, format, hook_type, hook, text and why_it_works. Optional fields include author and source_url. Use only material you have permission to share. Keep private samples out of Git. Restart Bureau after adding a file.

To inspect the examples without Bureau, run `python scripts/find_examples.py --stats` from this directory. Python is optional.
