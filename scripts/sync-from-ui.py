"""Copy the real UI's src/ into the prototype's src/, applying the README's
sync rules (see "Syncing with the real UI again").

Usage, from this folder:
    python scripts/sync-from-ui.py ../../itaap-commercialit-account-intelligence-ui/src src

Overwrites every ported file. Afterwards, re-apply the prototype-only hook
in src/views/Accounts.tsx (README) and review `git diff`."""
import os, re, sys

ui, proto = sys.argv[1], sys.argv[2]

# Not ported: Vite/SPA bootstrap (replaced by app/ + src/prototype/), tests,
# vanilla-extract styles, and files the prototype replaces with stand-ins.
SKIP_FILES = {
    'App.tsx', 'main.tsx', 'vite-env.d.ts', 'global-styles.css.ts', 'tailwind.css',
    'routes/index.tsx', 'screens/ScreenContainer/index.tsx',
    'screens/ScreenContainer/styles.css.ts', 'screens/ErrorScreen/index.tsx',
    'components/RoleGate.tsx', 'styles/tokens.css', 'assets/Philips_logo.png',
    'utils/zip.fixture.ts', 'testSetup.ts',
    # prototype stand-ins (kept as they are)
    'utils/apiClient.ts', 'utils/appConfig.ts', 'utils/msalConfig.ts',
    'utils/graphPhoto.ts', 'utils/adminRole.ts', 'components/Topbar.tsx',
}

CLASS_RENAMES = [
    ('flex-shrink-0', 'shrink-0'),
    ('flex-shrink', 'shrink'),
    ('flex-grow-0', 'grow-0'),
    ('flex-grow', 'grow'),
    ('shadow-sm', 'shadow-xs'),
    ('rounded-sm', 'rounded-xs'),
    ('drop-shadow-sm', 'drop-shadow-xs'),
    ('blur-sm', 'blur-xs'),
    ('outline-none', 'outline-hidden'),
]
# A class token: preceded by start/space/quote/backtick/colon (variant), and
# followed by end/space/quote/backtick. Keeps variants like hover:, focus:.
def rename_classes(text):
    for old, new in CLASS_RENAMES:
        text = re.sub(r'(?<=[\s"\'`:])' + re.escape(old) + r'(?=[\s"\'`;]|$)', new, text, flags=re.M)
    return text

def transform(rel, text):
    text = text.replace("'react-router-dom'", "'~/prototype/router'")
    text = text.replace('"react-router-dom"', '"~/prototype/router"')
    text = text.replace("'@azure/msal-react'", "'~/prototype/msal'")
    text = text.replace('~/pages/', '~/views/')
    text = text.replace("import philipsLogo from '~/assets/Philips_logo.png';",
                        "const philipsLogo = '/Philips_logo.png';")
    text = rename_classes(text)
    # React 19 types: useRef needs an initial value.
    text = re.sub(r'useRef<([^()]*?(?:\([^()]*\))?[^()]*?)>\(\)', r'useRef<\1>(undefined)', text)
    # lucide-react 1.x has no brand icons: use the prototype's copy.
    if re.search(r"import \{[^}]*\bLinkedin\b[^}]*\} from 'lucide-react';", text):
        text = re.sub(r'\bLinkedin, ', '', text, count=1)
        text = text.replace("from 'lucide-react';", "from 'lucide-react';\nimport { Linkedin } from '~/prototype/icons';", 1)
    if rel.endswith('.css') and '@apply' in text and '@reference' not in text:
        depth = rel.count('/')
        text = '@reference "' + '../' * (depth + 1) + 'app/globals.css";\n\n' + text
    return text

copied = []
for root, _, files in os.walk(ui):
    for f in files:
        full = os.path.join(root, f)
        rel = os.path.relpath(full, ui).replace(os.sep, '/')
        if rel in SKIP_FILES or re.search(r'\.test\.tsx?$', f):
            continue
        out_rel = re.sub(r'^pages/', 'views/', rel)
        out = os.path.join(proto, out_rel)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        with open(full, encoding='utf-8', newline='') as fh:
            text = fh.read()
        text = transform(rel, text)
        with open(out, 'w', encoding='utf-8', newline='') as fh:
            fh.write(text)
        copied.append(out_rel)
print(len(copied), 'files copied')
