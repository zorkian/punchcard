# Punchcard

A simple web app for tracking recurring maintenance items across vehicles, property, and equipment. Built to run entirely on Cloudflare's developer platform.

## Overview

Punchcard helps small family groups track maintenance tasks for things they own — cars, houses, boats, airplanes, lawn equipment, etc. Each item can have multiple recurring maintenance tasks, and each task completion is logged with optional files and notes.

## Features

- **Item Management**: Track different categories of things (vehicles, property, equipment)
- **Flexible Task Scheduling**:
  - Time-based intervals (every 3 months)
  - Usage-based intervals (every 100 hours)
  - Combined intervals (whichever comes first)
- **Completion Logging**: Record each time a task is completed with:
  - Timestamp
  - Notes
  - File attachments (receipts, photos, etc.)
  - Current meter readings
- **Interval Tracking**: Log meter readings (hours, miles) independently of task completions
- **Metadata**: Flexible key/value attributes on items and tasks
- **Multi-user**: Designed for small family group usage

## Tech Stack

Built entirely on Cloudflare's developer platform:

| Component | Cloudflare Service |
|-----------|-------------------|
| Compute | Workers |
| Database | D1 (SQLite) |
| File Storage | R2 |
| Frontend Hosting | Pages |
| Authentication | Access (or custom) |
| Caching | KV (optional) |

## Getting Started

```bash
# Install dependencies
npm install

# Run locally
npm run dev

# Deploy to Cloudflare
npm run deploy
```

## Project Structure

```
punchcard/
├── src/
│   ├── api/           # Worker API routes
│   ├── components/    # UI components
│   ├── pages/         # Page components
│   ├── lib/           # Shared utilities
│   └── db/            # Database schema and queries
├── public/            # Static assets
├── wrangler.toml      # Cloudflare configuration
└── schema.sql         # D1 database schema
```

## License

MIT
