\# 🎮 RetroTrack Games

\*\*Your games. Your memories. Your journey.\*\*

RetroTrack Games is a modern, intuitive web application designed for retro gaming enthusiasts who want to organize their game collections, track their progress and preserve their personal gaming memories.

The project focuses on simplicity, accessibility and a clean user experience, making game tracking enjoyable rather than complicated.

🌐 \*\*Live website:\*\* \[retrotrack.games](https://retrotrack.games)

\---

\## ✨ Features

\### Game Collection

\- Create and manage your personal game collection.

\- Organize games by platform, genre, developer and series.

\- Search, filter and sort your collection.

\- Switch between grid and list views.

\- Mark games as favorites, in progress or completed.

\### Game Completion Tracking

\- Record multiple playthroughs.

\- Track completion dates and playtime.

\- Maintain your personal gaming history.

\- Record personal achievements and milestones.

\### Gaming Memories

\- Preserve personal memories associated with games.

\- Record the year you played a game.

\- Upload images connected to your gaming experiences.

\- Save useful game-related links and soundtracks.

\### Platforms and Series

\- Explore gaming platforms and console models.

\- Organize games into series.

\- View platform information and associated games.

\### Dashboard and Statistics

\- View your collection at a glance.

\- Track completion progress.

\- Explore statistics by platform, genre, developer and release year.

\### Websites

\- Discover useful retro gaming websites.

\- Explore emulators, tools, communities and other gaming resources.

\### Personalization

\- Light and dark themes.

\- Responsive interface.

\- Multilingual support:

&#x20; - 🇬🇧 English

&#x20; - 🇭🇺 Hungarian

&#x20; - 🇩🇪 German

&#x20; - 🇬🇷 Greek

\### Account Management

\- User registration and authentication.

\- Personal profile management.

\- Password recovery.

\- Account deletion.

\- Login activity tracking.

\---

\## 🛠️ Technology Stack

| Technology | Purpose |

|---|---|

| HTML5 | Application structure |

| CSS3 | Styling and visual customization |

| Tailwind CSS 3 | Responsive interface and utility-based styling |

| Vanilla JavaScript | Application logic and interactivity |

| Supabase | Backend services |

| PostgreSQL | Database management |

| Supabase Auth | User authentication |

| Supabase Storage | Image and media storage |

| Supabase Edge Functions | Server-side operations |

| Lucide Icons | Interface iconography |

| Cloudflare Turnstile | Contact form protection |

| GitHub Pages | Static website hosting |

\---

\## 🏗️ Architecture

RetroTrack Games is built as a lightweight, modular single-page application using Vanilla JavaScript and hash-based routing.

The frontend communicates with Supabase for authentication, database operations and storage.

The application separates page templates, page controllers, reusable components and API modules to support maintainability and future development.

\### Project Structure

\- `index.html` — Main application shell

\- `pages/` — HTML page templates

\- `scripts/` — Application logic

&#x20; - `api/` — Database interaction modules

&#x20; - `components/` — Reusable interface components

&#x20; - `pages/` — Individual page controllers

&#x20; - `main.js` — Application initialization

&#x20; - `router.js` — Navigation and routing

&#x20; - `supabase.js` — Supabase client configuration

\- `locales/` — Translation files

\- `src/` — Tailwind CSS source

\- `style.css` — Compiled application stylesheet

\- `tailwind.config.js` — Tailwind CSS configuration

- `supabase/` — Backend configuration and source code
  - `functions/` — Edge Functions
  - `migrations/` — Database schema and migration history
  - `config.jsonc` — Local Supabase configuration
  - `seed.sql` — Local database seed data

\- `package.json` — Dependencies and build scripts

\- `.gitignore` — Git exclusion rules

\---

## 🚀 Local Development

RetroTrack Games supports an isolated local Supabase environment for development and testing without affecting production data.

### Prerequisites

- Node.js and npm
- Git
- Docker Desktop
- Visual Studio Code with Live Server

### Installation

Clone the repository:

```bash
git clone https://github.com/Derixen/RetroGameTracker.git
```

Navigate to the project directory:

```bash
cd RetroGameTracker
```

Install the dependencies:

```bash
npm ci
```

### Edge Function Secrets

Copy `supabase/functions/.env.example` to `supabase/functions/.env` and configure the required development credentials.

The `.env` file is excluded from version control. Never commit private credentials or service-role keys.

Use separate development credentials for external services wherever possible.

IGDB integration requires development credentials. Local contact form delivery is not currently configured.

### Start the Local Backend

Start Docker Desktop, then run:

```bash
npx supabase start
```

The database migrations and seed data initialize the local database on first startup.

| Service         | Local URL              |
| --------------- | ---------------------- |
| Frontend        | http://127.0.0.1:5500  |
| Supabase API    | http://127.0.0.1:54321 |
| Supabase Studio | http://127.0.0.1:54323 |
| Mailpit         | http://127.0.0.1:54324 |

### Frontend Development

Start the Tailwind CSS watcher:

```bash
npm run dev
```

Serve the project using the Live Server extension for Visual Studio Code.

Open http://127.0.0.1:5500 in your browser.

### Environment Separation

The frontend automatically selects the appropriate Supabase environment based on the hostname:

- `localhost` — Local development
- `127.0.0.1` — Local development
- `retrotrack.games` — Production

For an independent development environment, verify that the local publishable key in `scripts/supabase.js` matches the key provided by the local Supabase instance.

Unsupported hostnames are rejected to prevent accidental connections to production.

### Production Build

Generate the minified production stylesheet:

```bash
npm run build
```

The compiled stylesheet is saved as `style.css`.

### Stop the Local Backend

```bash
npx supabase stop
```

### Database Migrations

Database migrations, seed data, Supabase configuration and Edge Function source code are maintained in the `supabase/` directory.

Review and reconcile migration history before applying migrations to production.

Local seed data is intended for development and testing only.

---

\## 🔐 Security

RetroTrack Games uses Supabase authentication and Row Level Security to manage access to user data and administrative operations.

Administrative pages are protected through application-level authorization checks, while database access is controlled through backend security policies.

\---

\## 🎨 Design Philosophy

RetroTrack Games is built around five core principles:

\- \*\*Clean\*\* — A visually organized and uncluttered interface.

\- \*\*Simple\*\* — Intuitive navigation and straightforward interactions.

\- \*\*Fast\*\* — A lightweight and responsive experience.

\- \*\*Personal\*\* — A focus on individual gaming journeys and memories.

\- \*\*Retro-focused\*\* — Celebrating the history and culture of video games.

The goal is not to create the most complicated gaming tracker, but to create one that people genuinely enjoy using.

\---

\## 🗺️ Future Development

RetroTrack Games is an actively evolving project.

Potential areas of future development include:

\- Improved collection management.

\- Expanded gaming statistics.

\- Enhanced gaming memories.

\- Collection import and export.

\- Wishlist and backlog management.

\- Improved accessibility.

\- Performance optimization.

\- Automated testing.

\- Additional language support.

\---

\## 💬 Feedback

Suggestions, feedback and bug reports are welcome.

Visit \[retrotrack.games](https://retrotrack.games) to explore the application and use the website's contact form.

\---

\## 👤 Developer

Developed and maintained by \[Derixen](https://github.com/Derixen).

Built with a passion for retro gaming, technology and preserving gaming history.

\---

\*\*RetroTrack Games — Your games. Your memories. Your journey.\*\*
