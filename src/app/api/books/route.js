import { createClient } from "@/lib/supabase/server";
import { listUserBooks, deleteUserBook } from "@/lib/rag";

export async function GET(request) {
  const supabase = await createClient();
  // console.log("Supabase client created:", supabase.auth);

  const {
    data: { user, error },
  } = await supabase.auth.getUser();
  console.log(
    "AUTH DEBUG:",
    `{
    user: ${user?.email ?? null},
    error: ${error?.message ?? null},
    cookieNames: ${request.cookies.getAll().map((c) => c.name)},
  }`,
  );
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  console.log("Fetching Books...");
  const books = await listUserBooks(supabase);
  console.log("Books retrieved:", books);
  return Response.json({ books });
}

export async function DELETE(request) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { bookId } = await request.json();
  if (!bookId) {
    return Response.json({ error: "bookId is required" }, { status: 400 });
  }
  await deleteUserBook(supabase, bookId);
  return Response.json({ success: true });
}
