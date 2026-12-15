import hashlib, json, os, stat, sys
from pathlib import Path
root = Path(sys.argv[1]).resolve(strict=True)
digest = hashlib.sha256()
files = directories = links = 0
for base, dirs, names in os.walk(root, followlinks=False):
    dirs.sort()
    names.sort()
    for name in sorted(dirs + names):
        path = Path(base, name)
        info = path.lstat()
        relative = path.relative_to(root).as_posix()
        if getattr(info, "st_reparse_tag", 0) or stat.S_ISLNK(info.st_mode):
            kind, payload = "link", os.readlink(path)
            links += 1
            if name in dirs:
                dirs.remove(name)
        elif path.is_dir():
            kind, payload = "directory", ""
            directories += 1
        else:
            content = hashlib.sha256()
            with path.open("rb") as source:
                for block in iter(lambda: source.read(1048576), b""):
                    content.update(block)
            kind, payload = "file", content.hexdigest()
            files += 1
        digest.update(json.dumps([relative, kind, payload], ensure_ascii=True).encode("ascii") + b"\n")
print(json.dumps(dict(sha256=digest.hexdigest(), files=files, directories=directories, links=links)))
