# Personal Recipe & Pantry Assistant

Recipe RAG is a personal recipe and pantry assistant that searches your own uploaded cookbooks and returns grounded recommendations. It uses Google Gemini embeddings and Supabase pgvector to retrieve relevant recipe sections, then Gemini generates an answer using only that retrieved context.

See [the project workflow diagram](./docs/workflow.md) for authentication, API,
database, upload, and recipe-answer flows.

## Features

- Upload recipe books as PDF, Markdown, or plain text files up to 15 MB
- Split documents into overlapping, page-aware text chunks
- Generate `gemini-embedding-001` vectors and store them in Supabase
- Filter retrieval by one or more uploaded recipe books
- Ask for meals based on ingredients, prep time, mood, equipment, or cooking method
- Stream grounded Gemini responses in the browser
- Keep each user's books and recipe chunks private with Supabase Row Level Security
- Sign in with email/password or Google OAuth

## Tech Stack

- Next.js 16 App Router and React 19
- Supabase Auth and Postgres
- pgvector with 3072-dimensional `halfvec` embeddings
- Google Gemini API through `@google/genai`
- `unpdf` for PDF text extraction
- Tailwind CSS 4

## How It Works

1. A signed-in user uploads a `.pdf`, `.md`, or `.txt` recipe book.
2. The server extracts and chunks the text.
3. Gemini creates an embedding for every chunk.
4. Supabase stores the chunks and embeddings in per-user `recipe_books` and `recipes` tables.
5. A question is embedded and matched against the user's recipes with cosine similarity.
6. The best matches are sent to Gemini as the answer context, and the response is streamed to the UI.

## Prerequisites

- Node.js 22 or later
- npm
- A Supabase project
- A Google Gemini API key

## Supabase Setup

1. Create a Supabase project.
2. Open the Supabase SQL editor.
3. Run the SQL in [`query/create.txt`](query/create.txt).

The SQL enables `pgvector`, creates the `recipe_books` and `recipes` tables, adds vector and ownership indexes, enables Row Level Security, and creates the `match_recipes` search function.

### Authentication

In Supabase Authentication settings:

- Enable email/password authentication.
- Optionally enable Google OAuth and configure its provider credentials.
- Add `http://localhost:3000/auth/callback` to the allowed redirect URLs for local development.
- For production, add `https://YOUR_DOMAIN/auth/callback`.

## Environment Variables

Create `.env.local` in the project root:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
GEMINI_API_KEY=YOUR_GEMINI_API_KEY
```

| Variable                               | Purpose                                                 |
| -------------------------------------- | ------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`             | Supabase project URL used by browser and server clients |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key used with enabled RLS policies |
| `GEMINI_API_KEY`                       | Server-side key for embeddings and generated answers    |

Do not expose the Gemini key with a `NEXT_PUBLIC_` prefix.

## Local Development

```bash
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

You will be redirected to `/login` until you authenticate.

## Usage

1. Create an account or sign in.
2. Upload a recipe book in PDF, Markdown, or text format.
3. Wait for the server to split, embed, and index the file.
4. Optionally choose one or more uploaded books to narrow the search scope.
5. Ask a question or select one of the suggested prompts.
6. The response identifies the exact retrieved recipe titles and explains whether they fit the request.

For example:

- "Give me a quick 20-minute dinner using chickpeas and spinach with no oven."
- "I want comfort food with noodles in under 25 minutes."
- "Do I have any dessert recipes with chocolate?"

## Available Scripts

| Command         | Purpose                              |
| --------------- | ------------------------------------ |
| `npm run dev`   | Start the Next.js development server |
| `npm run build` | Create a production build            |
| `npm run start` | Run the production build             |
| `npm run lint`  | Run ESLint                           |

## Data Ingestion Script

The optional script in `scripts/ingest.js` reads Markdown or text files from `data/recipes/` and writes their embeddings to `data/embeddings.json`.

```bash
GEMINI_API_KEY=YOUR_GEMINI_API_KEY node scripts/ingest.js
```

This local JSON file is a development/sample artifact. The web application retrieves user-uploaded recipes from Supabase rather than reading `data/embeddings.json`.

## API Routes

| Route            | Method   | Purpose                                        |
| ---------------- | -------- | ---------------------------------------------- |
| `/api/upload`    | `POST`   | Upload and index a recipe book                 |
| `/api/books`     | `GET`    | List the signed-in user's books                |
| `/api/books`     | `DELETE` | Delete a book and its chunks                   |
| `/api/chat`      | `POST`   | Retrieve matching recipes and stream an answer |
| `/auth/callback` | `GET`    | Exchange a Supabase OAuth code for a session   |

## Production Build

```bash
npm ci
npm run build
npm run start
```

Configure the environment variables in the deployment platform and ensure the production OAuth callback URL is registered in Supabase.
