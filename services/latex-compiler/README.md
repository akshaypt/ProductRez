# latex-compiler

A small service that turns one LaTeX document into a PDF with a real pdfTeX, the way Overleaf's compile service does,
for the Resume Writer. The app never calls it directly: the `compile-latex` edge function checks sign-in and Pro first.

```
Browser ──> compile-latex (Supabase edge function: sign-in, Pro, size, throttle) ──> this service ──> pdflatex
```

## What it does (and refuses)

- `POST /compile` with `{ "source": "\\documentclass..." }` returns `{ ok, pdf (base64), pages, errors[], warnings[], ms }`.
- Needs the header `x-compiler-key`. If `COMPILER_KEY` is not set the server refuses every request.
- One file only. No shell escape; file access is limited to the working folder; commands that read or write files,
  run programs or script TeX are rejected before compiling. 12 second limit, 120 KB source, 5 MB PDF, 3 compiles at once.
- Errors come back with the line number, so the editor can underline and jump to it.

Measured on TeX Live 2023: a one-page resume compiles in about 0.3 to 1 second.

## Run it locally

```bash
sudo apt-get install -y texlive-latex-base texlive-latex-recommended texlive-latex-extra \
  texlive-fonts-recommended texlive-fonts-extra lmodern tex-gyre
COMPILER_KEY=devkey DEV_CORS=1 PORT=8099 node services/latex-compiler/server.mjs
# Point the app at it (demo mode only):
VITE_LATEX_DEV_URL=http://localhost:8099 VITE_LATEX_DEV_KEY=devkey npm run dev
npm test -- tests/latexCompiler.test.ts      # runs against the real compiler; skipped if pdflatex is missing
```

## Host it (Google Cloud Run, scales to zero)

```bash
cd services/latex-compiler
gcloud run deploy latex-compiler --source . --region asia-south1 \
  --memory 1Gi --cpu 1 --concurrency 3 --timeout 30 --min-instances 0 --max-instances 3 \
  --allow-unauthenticated --set-env-vars COMPILER_KEY=<a long random string>
```

(`--allow-unauthenticated` only opens the URL; every request still needs `x-compiler-key`.)

Then give the edge function the address and the key:

```bash
supabase secrets set LATEX_COMPILER_URL=https://latex-compiler-xxxx.a.run.app LATEX_COMPILER_KEY=<the same string> --project-ref wsoahtpfjuihyyjorqwu
```

Until both secrets exist the Writer behaves as before: the form with the built-in preview, and Download PDF uses the
browser's Save as PDF.

## Known limits

- The first request after idle waits for a cold start (a few seconds with this image size).
- One TeX Live. Packages and fonts that are not in the image fail with "not available here".
- The per-person throttle in the edge function is best effort (it lives in one function instance).
