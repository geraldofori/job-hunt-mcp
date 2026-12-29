# job-hunt-mcp

> **TL;DR:** A local-first TypeScript MCP server for evidence-backed CV tailoring, ATS parse-health checks, German (*Lebenslauf*) and English CV rendering, voice-checked cover letters, and career story tracking. Works with Cursor and OpenCode over `stdio` with no LLM API key required.

## Why this exists

LLMs are great at drafting and tailoring text, but bad at enforcing facts and keeping PDF layouts stable. `job-hunt-mcp` separates the two:

- **Your MCP client (Cursor or OpenCode)** handles reading job postings, reasoning, and drafting.
- **This server** holds your single source of truth (`profile.json`), enforces deterministic fact and voice gates, and renders clean A4 PDFs with `pdfkit`.

## Features

- **Truth-gated CV resolution**: Variants can only select, order, and reword items from `profile.json`. Unknown skills, bullets, or projects throw a `CVError`.
- **English and German (*Lebenslauf*) support**: Frozen single-column A4 layout with Carlito fonts, clickable links, and bilingual ATS section detection (`PROFILE`/`KURZPROFIL`, `WORK EXPERIENCE`/`BERUFSERFAHRUNG`, etc.).
- **Deterministic ATS checker**: Extracts PDF text via `pdfjs-dist`, checks section headings, contact placement, date consistency, page count, and weighted keyword coverage.
- **Voice-checked cover letters**: Enforces prose-only format, no address line, a 120-word body default, banned AI-tell checks, and an untraceable-number gate.
- **Snapshots and undo**: Snapshot `profile.json` and main variants before edits, and restore on demand.
- **Career story bank**: Save and search STAR-format stories by tag or keyword.
- **Client installer**: Configure Cursor (`~/.cursor/mcp.json`) or OpenCode (`~/.config/opencode/opencode.json`) with automatic backups.

## Quick start

```bash
npm install
npm run gates
npm run build
```

Connect to Cursor or OpenCode:

```bash
npx tsx src/cli.ts install --client cursor --dry-run
npx tsx src/cli.ts install --client opencode --dry-run
```

Set `JOB_HUNT_HOME` to your private data folder (defaults to `~/Documents/CVs`). Personal data is never stored in this repository.

## Credits

Inspired by [sindhujaIBM/career-mcp](https://github.com/sindhujaibm/career-mcp), `zovo-one/mcp-resume`, [Conorcparis/job-hunter-lite](https://github.com/Conorcparis/job-hunter-lite), and [RohiRIK/jobsearch-plugin](https://github.com/RohiRIK/jobsearch-plugin).

## License

[MIT](LICENSE)
