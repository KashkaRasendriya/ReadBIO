<div align="center">

<img src="./public/favicon.svg" width="64" height="64" alt="ReadBIO Logo" />

# ReadBIO

**Your personal online CV & portfolio — clean, fast, and easy to edit without writing code.**

ReadBIO is an open-source recreation of Read.cv

An open-source, unofficial recreation of **Read.cv** — a personal CV & portfolio builder so anyone can create a minimalist CV website, customize it visually from a built-in dashboard, and publish it online for free.

<p>
  <a href="#preview">Preview</a> •
  <a href="#table-of-contents">Table of Contents</a> •
  <a href="#option-1-publish-online-with-vercel">Publish Online</a> •
  <a href="#option-2-run-on-your-computer">Run Locally</a> •
  <a href="#frequently-asked-questions">FAQ</a>
</p>

<p>
  <img src="https://img.shields.io/badge/React-19-171717?style=flat-square&logo=react&logoColor=61DAFB" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-171717?style=flat-square&logo=typescript&logoColor=3178C6" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-171717?style=flat-square&logo=tailwindcss&logoColor=06B6D4" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/Deploy-Vercel_Ready-171717?style=flat-square&logo=vercel&logoColor=white" alt="Vercel Ready" />
  <img src="https://img.shields.io/badge/License-MIT-171717?style=flat-square" alt="MIT License" />
</p>

**Language:** 🇬🇧 English · [🇮🇩 Bahasa Indonesia](./README.id.md)

</div>

---

## Preview

<p align="center">
  <img src="./docs/screenshots/cv-page.png" alt="ReadBIO Main CV Preview" width="100%" />
</p>

| Owner Dashboard & Live Preview (`/admin`) | Writing & Articles (`/writing/:slug`) |
| :---: | :---: |
| <img src="./docs/screenshots/admin-dashboard.png" alt="ReadBIO Owner Dashboard" width="100%" /> | <img src="./docs/screenshots/writing.png" alt="ReadBIO Writing Page" width="100%" /> |

---

## Table of Contents

Pick any section below to jump straight to what you need:

1. [Preview](#preview) — Where to showcase website & dashboard screenshots
2. [What is ReadBIO?](#what-is-readbio) — Plain-language overview of the project
3. [Key Features](#key-features) — Everything included out of the box
4. [Which Setup Path Should You Choose?](#which-setup-path-should-you-choose) — Online vs. local computer comparison
5. [Option 1: Publish Online with Vercel](#option-1-publish-online-with-vercel) — Easiest way to go live (no coding tools needed)
6. [Option 2: Run on Your Computer](#option-2-run-on-your-computer) — Try and edit privately on your own laptop
7. [Using Your Dashboard](#using-your-dashboard) — Quick guide to filling out your CV in `/admin`
8. [Frequently Asked Questions](#frequently-asked-questions) — Common beginner questions & quick fixes
9. [For Developers](#for-developers) — [Tech Stack](#tech-stack) · [Available Commands](#available-commands) · [Project Structure](#project-structure)
10. [License](#license) — Free to use and customize

---

## What is ReadBIO?

**ReadBIO** is an open-source recreation of **Read.cv** (a beloved online CV platform that has since shut down).

It is designed for **everyone** — including people with zero programming background — who wants a clean, personal CV and portfolio website on their own link. Instead of editing code files whenever you update your job, school, or projects, ReadBIO gives you a **visual Owner Dashboard** right in your web browser where you can type, upload photos, preview changes, and save them live.

---

## Key Features

- **Clean, Responsive CV Website**
  - Main CV page (`/`), dedicated Writing/Articles list (`/writing`), and individual article pages (`/writing/:slug`).
  - Built-in **Light Mode & Dark Mode** toggle so visitors can read comfortably.
  - Starts completely blank (**clean-state**) with no fake sample text or someone else's personal data.
- **Visual Owner Dashboard (`/admin`)** — *Edit everything without touching code*
  - **Profile & About:** Upload and crop a circular profile photo (`400×400`), set your name, short tagline (*headline*), location, pronouns, search-engine details (SEO), and write an *About* bio with simple text formatting (Markdown).
  - **Content Manager:** Manage built-in sections (*Volunteering*, *Education*, *Awards*, *Speaking*, *Contact*, *Writing*) or create custom sections — complete with search, drag-and-drop reordering, item duplication, and image uploads (`JPEG`, `PNG`, `WebP`, `AVIF` up to `5 MB`).
  - **6 Ready-Made Layouts:** Choose how each section looks using `timeline`, `project`, `certification`, `skill`, `list`, or `blank`.
  - **Live Preview:** See how your CV looks in real time before clicking save.
- **Guided First-Time Setup (`/onboarding`)**
  - When opened for the first time without a password (locally or on Vercel with Blob Storage connected), `/admin` automatically guides you to `/onboarding` so you can create your Admin password (`STUDIOPIN`) in seconds.

---

## Which Setup Path Should You Choose?

| Path | Best For | What You Need | Difficulty |
| :--- | :--- | :--- | :--- |
| **[Option 1: Publish Online (Vercel)](#option-1-publish-online-with-vercel)** | Getting a public website link right away | Free GitHub & Vercel accounts (just your browser) | ⭐ Beginner-Friendly |
| **[Option 2: Run on Your Computer](#option-2-run-on-your-computer)** | Testing or editing privately on your laptop first | Free **Node.js** software installed on your PC/Mac | ⭐⭐ Guided Step-by-Step |

---

## Option 1: Publish Online with Vercel

**Vercel** is a free website hosting platform, and **Vercel Blob** is its built-in cloud storage where your uploaded photos and CV edits stay safely saved online. You can deploy ReadBIO entirely from your web browser.

### Step 1: Copy This Project to Your GitHub Account
1. Make sure you are signed in to [GitHub](https://github.com/).
2. Click the **Fork** button at the top-right corner of this repository page, then click **Create fork**. This creates your own personal copy of ReadBIO.

### Step 2: Import & Deploy on Vercel
1. Go to [vercel.com](https://vercel.com/) and sign in with your **GitHub** account.
2. Click **Add New...** → **Project**.
3. Find your forked **ReadBIO** repository and click **Import**.
4. Leave the build settings as they are (they are already configured automatically in `vercel.json`):
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
5. Click **Deploy** and wait 1–2 minutes until it finishes.

### Step 3: Turn On Cloud Storage (Vercel Blob)
> [!IMPORTANT]
> **Do not skip this step!** Without Blob Storage, edits made in `/admin` cannot be saved permanently on the public internet.

1. Open your new project in the **Vercel Dashboard** and click the **Storage** tab at the top.
2. Click **Create Database** (or **Create Store**) → choose **Blob** → click **Continue / Create**.
3. Connect it to your project for both **Production** and **Preview** environments. Vercel will automatically link the storage keys (`BLOB_STORE_ID` / `BLOB_READ_WRITE_TOKEN`) for you.

> [!WARNING]
> **Connecting Blob does NOT redeploy automatically!** Your live site will still show a red **`Vercel Blob: Not Connected`** badge until you manually **Redeploy** in **Step 4** below.

### Step 4: Redeploy on Vercel & Set Your Password via `/onboarding`
Because Vercel only applies newly connected Storage to **new** deployments, you must trigger one redeploy before opening `/admin`:

1. In your **Vercel Project Dashboard**, click the **Deployments** tab in the top navigation bar.
2. Look at the top deployment row (labeled **Production** / **Current**), then click the **three-dots menu (`...`)** on the far right of that row.
3. Click **Redeploy**, then click the **Redeploy** button again in the popup confirmation window (leave *Use existing Build Cache* unchecked if unsure, or keep default).
4. Wait ~1–2 minutes until the new deployment finishes and shows **Ready** (green).
5. Visit your live website URL and add **`/admin`** to the end (for example `https://your-project.vercel.app/admin`). You will see the green **`Vercel Blob: Connected`** status and be directed to **`/onboarding`** to create your `STUDIOPIN` Admin password right in your browser!

> *(Optional)* You do **not** need to add `STUDIOPIN` in Vercel Environment Variables for initial setup. Only add it in **Settings → Environment Variables** (and redeploy) if you ever want to override or reset your password later.

<details>
<summary>Alternative: Deploy using Vercel CLI (for terminal users)</summary>

1. Install Vercel CLI globally and log in:
   ```bash
   npm install -g vercel
   vercel login
   ```
2. Inside the project folder, create the initial deployment:
   ```bash
   vercel
   ```
3. Connect **Vercel Blob Storage** in the Vercel Dashboard (**Storage → Blob**), then publish to your live production URL:
   ```bash
   vercel --prod
   ```
4. Open your live URL and visit **`/admin`** to set your `STUDIOPIN` password via `/onboarding`.

</details>

---

## Option 2: Run on Your Computer

Want to try ReadBIO privately on your own computer first? Follow these 3 steps.

### Step 1: Install Node.js
**Node.js** is the free engine that lets your computer run modern websites locally (it also includes **npm**, which downloads the app's building blocks).

1. Download the **LTS (Long Term Support)** version from [nodejs.org](https://nodejs.org/) — make sure it is **Node.js 20 or newer**.
2. Run the installer with default settings (*Next → Install*).
3. Verify it worked by opening your **Terminal** (or **PowerShell / Command Prompt** on Windows) and running:
   ```bash
   node -v
   npm -v
   ```
   If both lines print a version number (such as `v20.x.x` or `v24.x.x`), you are ready.

### Step 2: Download ReadBIO & Install Packages
Pick whichever method feels easier:

- **Method A — Download ZIP (No Git required):**
  1. Click the green **`<> Code`** button at the top of this page → click **Download ZIP**.
  2. Unzip (extract) the downloaded folder anywhere on your computer.
  3. Open your **Terminal / PowerShell** inside that extracted folder.

- **Method B — Using Git:**
  ```bash
  git clone https://github.com/KashkaRasendriya/ReadBIO.git
  cd ReadBIO
  ```

Next, install the project's required packages (this only needs to be done once):

```bash
npm install
```

### Step 3: Start the Website & Create Your Password
Run this command in your terminal:

```bash
npm run dev
```

This starts both the local backend server (`http://localhost:3001`) and the website (`http://localhost:5173`).

Now open your browser and visit **`http://localhost:5173`**:
1. Because this is your first run, ReadBIO automatically takes you to **`http://localhost:5173/onboarding`**.
2. Type a strong Admin password and click **Save Password & Continue**.
3. Open **`http://localhost:5173/admin`** anytime to build and preview your CV!

<details>
<summary>Optional: Configure password manually using a <code>.env</code> file</summary>

You do **not** need a `.env` file when running locally, because `/onboarding` handles it for you. If you still prefer setting `STUDIOPIN` via file:

1. Copy `.env.example` to `.env`:
   - Windows PowerShell: `Copy-Item .env.example .env`
   - macOS / Linux / Git Bash: `cp .env.example .env`
2. Open `.env` and set `STUDIOPIN=` to a strong password (min 8 chars, mixed case + number).

> Never share or upload `.env` or the `data/` folder to GitHub — both are already ignored in `.gitignore`.

</details>

---

## Using Your Dashboard

Once you sign in at **`/admin`**, filling out your CV takes just a few minutes:

1. **Profile & About:** Upload your avatar photo (built-in circular cropper), enter your name, headline, location, and a short intro.
2. **Categories & Order:** Enable the sections you want (*Education*, *Awards*, *Volunteering*, *Speaking*, *Contact*, *Writing*) or add custom categories using one of the 6 layouts (`timeline`, `project`, `certification`, `skill`, `list`, `blank`).
3. **Content:** Add items to each section, drag and drop to reorder them, attach project screenshots (`JPEG`, `PNG`, `WebP`, `AVIF` up to `5 MB`), and use **Live Preview** before saving.

> [!NOTE]
> **📌 Optional GIF / Screenshot Spot:** If you want to show visitors how smooth the editor feels, adding a short GIF or screenshot of the `/admin` live preview right below this section works great!

---

## Frequently Asked Questions

<details>
<summary><strong>Do I need to know how to code to use ReadBIO?</strong></summary>

**No.** Once deployed to Vercel (Option 1) or started locally (Option 2), you edit everything visually inside the `/admin` dashboard in your browser — just like filling out a form.

</details>

<details>
<summary><strong>Where is my CV data and uploaded photos stored?</strong></summary>

- **On your computer:** Automatically saved inside the local `data/` folder.
- **Online on Vercel:** Saved securely in **Vercel Blob Storage** so your updates and uploaded images stay online permanently.

</details>

<details>
<summary><strong>How do I change or reset my Admin password?</strong></summary>

- **On Vercel:** Go to **Project Settings → Environment Variables**, update `STUDIOPIN`, and **Redeploy**.
- **On your computer:** Update `STUDIOPIN` in `.env` (if using one), or stop the server and remove `data/auth.json` to run `/onboarding` again.

</details>

<details>
<summary><strong>Why do my `/admin` changes not save after deploying to Vercel?</strong></summary>

Make sure you completed **Step 3** and **Step 5** of the Vercel guide: **Vercel Blob Storage** must be created and connected to your project, and you must **Redeploy** after adding `STUDIOPIN` and Blob Storage.

</details>

---

## For Developers

### Tech Stack

- **Frontend:** React 19, Vite 6, TypeScript, Tailwind CSS v4, React Router v7, `lucide-react`, `react-markdown` + `remark-gfm`
- **Backend:** Node.js + Express (`server/`) and Vercel Serverless Function (`api/index.ts`), `zod` validation, `scrypt` password hashing, HMAC-SHA256 signed session cookies
- **Storage:** Local disk (`data/`) in local mode; Vercel Blob (`@vercel/blob`) in production
- **Testing & Quality:** Vitest, Testing Library, ESLint

### Available Commands

| Command | Description |
| :--- | :--- |
| `npm run dev` | Runs the local API server (`3001`) and Vite frontend (`5173`) together |
| `npm run typecheck` | Checks TypeScript types for both frontend and server |
| `npm run lint` | Runs ESLint across the codebase |
| `npm test` | Runs the automated test suite with Vitest |
| `npm run build` | Builds the frontend (`dist/`) and server (`dist-server/`) |
| `npm start` | Runs the production build locally (default port `3001`) |

### Project Structure

```text
ReadBIO/
├── api/index.ts         # Vercel Serverless Function entry point
├── public/              # Static assets (favicon, default avatar, theme init)
├── server/              # Express backend (auth, routes, storage, upload validation)
├── shared/              # Shared TypeScript types, clean-state defaults, sanitization
├── src/                 # React + TypeScript + Tailwind CSS frontend
├── tests/               # Automated tests (Vitest & Testing Library)
├── .env.example         # Example environment variable configuration
├── vercel.json          # Vercel build, security headers, and route rewrites
└── package.json         # Dependencies and npm scripts
```

---

## License

This project is open-source under the [MIT License](./LICENSE). Feel free to use, customize, and publish your own personal CV from it.
