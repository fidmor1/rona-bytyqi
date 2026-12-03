import Link from "next/link";

export default function NotFound() {
  return (
    <div className="container-luxe py-32 text-center">
      <p className="eyebrow">404</p>
      <h1 className="display mt-4 text-5xl">Page not found · Faqja nuk u gjet</h1>
      <p className="mx-auto mt-5 max-w-md text-stone">The page you are looking for does not exist or has moved.</p>
      <Link href="/" className="btn-primary mt-10">RONA BYTYQI</Link>
    </div>
  );
}
