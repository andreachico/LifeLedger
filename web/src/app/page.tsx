import { redirect } from "next/navigation";

// "Dashboard" is the default workspace route whenever the app is opened or a
// logged-in user lands on the root URL.
export default function Home() {
  redirect("/overview");
}
