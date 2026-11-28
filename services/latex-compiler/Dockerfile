# Compile service for the Resume Writer: a real pdfTeX behind a tiny HTTP server.
# NOT BUILT OR RUN IN CI YET. The compile logic itself is tested against TeX Live 2023 (tests/latexCompiler.test.ts).
FROM node:22-bookworm-slim

# The package set ProductRez templates and typical hand-written resumes use (fullpage, titlesec, enumitem, hyperref,
# fancyhdr, fontawesome5, bookmark, lastpage, setstretch, CormorantGaramond, charter, tgheros/tgpagella/tgtermes, lmodern).
# texlive-fonts-extra is large (about 2 GB installed). Trimming it to the families we offer is a good follow-up.
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      texlive-latex-base texlive-latex-recommended texlive-latex-extra \
      texlive-fonts-recommended texlive-fonts-extra lmodern tex-gyre \
 && rm -rf /var/lib/apt/lists/* /usr/share/doc /usr/share/man /usr/share/texlive/texmf-dist/doc \
 && pdflatex --version | head -1

WORKDIR /app
COPY compile.mjs server.mjs ./

# Run as an unprivileged user. Set COMPILER_KEY (required) and optionally PORT / MAX_PARALLEL.
RUN useradd --system --no-create-home compiler
USER compiler
ENV PORT=8080 MAX_PARALLEL=3
EXPOSE 8080
CMD ["node", "server.mjs"]
