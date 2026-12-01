import { redirect } from "next/navigation";

/** Uploading now happens in the chat composer on the home page. */
export default function UploadPage() {
  redirect("/app");
}
