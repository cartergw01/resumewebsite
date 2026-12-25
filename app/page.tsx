import IslandHome from "@/components/IslandHome";
import { breadcrumbJsonLd, jsonLdScript, webPageJsonLd } from "@/lib/seo";

export default function Page() {
  return (
    <>
      <script
        {...jsonLdScript([
          webPageJsonLd("home"),
          breadcrumbJsonLd([{ name: "Home", path: "/" }]),
        ])}
      />

      <IslandHome />
    </>
  );
}
