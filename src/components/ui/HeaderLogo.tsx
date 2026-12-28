import Image from "next/image";

/** The client's logo, as supplied, for the top bars. The link around it carries the name. */
export function HeaderLogo() {
  return <Image src="/logo-horizontal.svg" alt="" width={690} height={156} priority className="h-9 w-auto md:h-10" />;
}
