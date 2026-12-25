# Runs every screen test in a real browser (Playwright, Chromium) against the built app in docs/.
# Each test prints "errors [...]"; any page error, traceback or failed check fails the run.
import glob, os, subprocess, sys
here = os.path.dirname(os.path.abspath(__file__))
failed = []
for f in sorted(glob.glob(os.path.join(here, '*.py'))):
    if f.endswith('run.py'): continue
    name = os.path.basename(f)[:-3]
    r = subprocess.run([sys.executable, f], capture_output=True, text=True, timeout=240)
    out = r.stdout + r.stderr
    bad = r.returncode != 0 or 'Traceback' in out or any(l.strip().startswith(('errors [', 'ERR [')) and not l.strip().endswith('[]') and "errors []" not in l for l in out.splitlines() if 'errors' in l or 'ERR' in l)
    print(('FAIL ' if bad else 'ok   ') + name)
    if bad: failed.append(name); print(out[-1500:])
print(f"{'UI TESTS OK' if not failed else 'UI TESTS FAILED: ' + ', '.join(failed)}")
sys.exit(1 if failed else 0)
