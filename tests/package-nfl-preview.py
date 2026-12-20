"""Run from repository root with esbuild in PATH or ESBUILD set."""
import os, subprocess, json
src=subprocess.check_output([os.getenv('ESBUILD','esbuild'),'supabase/functions/ob-nfl-previews/index.ts',
 '--bundle','--platform=neutral','--target=es2022','--format=esm','--minify'],text=True)
print(json.dumps([dict(name='index.ts',content=src)]))
