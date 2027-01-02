# Project workflow

The application is a Next.js recipe assistant. Supabase provides authentication
and PostgreSQL storage, while Gemini creates embeddings and generates grounded
answers.

![Pictorial overview of authentication, upload, database, and chat workflows](./workflow.svg)

## End-to-end workflow

```mermaid
flowchart TD
    Visitor[Visitor] --> Browser[Next.js browser app]
    Browser --> Proxy[Next proxy checks Supabase session]
    Proxy -->|No session on protected page| Login[Login and sign-up page]
    Proxy -->|Signed in| Home[Recipe assistant home]

    Login -->|Email sign-in or sign-up| Auth[Supabase Auth]
    Auth -->|Session cookie| Browser
    Login -->|Google sign-in| Google[Google OAuth]
    Google --> Callback["GET /auth/callback"]
    Callback -->|Exchange code for session| Auth
    Callback -->|Success| Home
    Callback -->|Failure| Login
    Home -->|Sign out| Auth
    Auth -->|Session cleared| Login

    Home -->|GET /api/books| BooksAPI["/api/books"]
    BooksAPI --> ApiAuth{Authenticated user?}
    ApiAuth -->|No| Unauthorized[401 JSON response]
    ApiAuth -->|Yes| BooksDB[(Supabase PostgreSQL)]
    BooksDB -->|User's book list| Home

    Home -->|POST /api/upload with PDF, MD, or TXT| UploadAPI["/api/upload"]
    UploadAPI --> UploadAuth{Authenticated and valid file?}
    UploadAuth -->|No| UploadError[4xx JSON response]
    UploadAuth -->|Yes| Extract[Extract text and split into chunks]
    Extract -->|Chunk text| EmbedUpload[Gemini embedding API]
    EmbedUpload -->|Chunk vectors| Store[Replace same-source book and save chunks]
    Store --> BooksDB
    Store -->|Book and chunk count| Home

    Home -->|POST /api/chat with question and optional book IDs| ChatAPI["/api/chat"]
    ChatAPI --> ChatAuth{Authenticated and valid question?}
    ChatAuth -->|No| ChatError[401 or 400 JSON response]
    ChatAuth -->|Yes| EmbedQuery[Gemini embedding API]
    EmbedQuery -->|Query vector| Match["match_recipes PostgreSQL RPC"]
    Match -->|Top matching chunks for current user and selected books| BooksDB
    BooksDB -->|Recipe context and similarity scores| Prompt[Build grounded prompt]
    Prompt --> Gemini[Gemini content generation]
    Gemini -->|Stream answer text| ChatAPI
    ChatAPI -->|Text stream and X-Recipe-Sources header| Home

    Home -.->|DELETE /api/books with bookId; endpoint available| DeleteAPI["/api/books"]
    DeleteAPI --> DeleteAuth{Authenticated user?}
    DeleteAuth -->|Yes| BooksDB

    subgraph Offline["Offline local ingestion (separate from app runtime)"]
        RecipeFiles[data/recipes files] --> Ingest[scripts/ingest.js]
        Ingest -->|Gemini embeddings| LocalJSON[data/embeddings.json]
    end
```

## Database relationships

The SQL setup in `query/create.txt` defines the tables, indexes, row-level
security policies, and `match_recipes` function used by the app.

```mermaid
erDiagram
    AUTH_USERS ||--o{ RECIPE_BOOKS : owns
    AUTH_USERS ||--o{ RECIPES : owns
    RECIPE_BOOKS ||--o{ RECIPES : contains

    AUTH_USERS {
        uuid id PK
    }
    RECIPE_BOOKS {
        uuid id PK
        uuid user_id FK
        text source
        text title
        int chunk_count
        timestamptz created_at
    }
    RECIPES {
        uuid id PK
        uuid user_id FK
        uuid book_id FK
        text title
        text content
        halfvec_3072 embedding
        timestamptz created_at
    }
```

Each book belongs to an authenticated user and has recipe chunks. Both tables
have row-level security policies scoped to `auth.uid()`. The vector-search RPC
also filters to the current user, optionally narrows by selected book IDs, and
returns the closest chunks.

## API summary

| Endpoint | Flow |
| --- | --- |
| `GET /api/books` | Requires a session; lists the user's books. |
| `DELETE /api/books` | Requires a session and `bookId`; deletes that book and its chunks. |
| `POST /api/upload` | Requires a session; accepts PDF, Markdown, or text up to 15 MB, extracts and chunks text, embeds it, and stores the book and chunks. |
| `POST /api/chat` | Requires a session and question; embeds the question, searches matching chunks, asks Gemini for a recipe-grounded response, and streams it with source metadata. |
| `GET /auth/callback` | Exchanges the OAuth code for a Supabase session and redirects to the app, or back to login on failure. |

`scripts/ingest.js` is a separate local workflow that embeds files in
`data/recipes` into `data/embeddings.json`; the current chat API searches
Supabase and does not read that JSON file.
