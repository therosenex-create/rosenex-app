import type { Metadata } from "next";
import { COMPANY, VALUES } from "@/lib/site";

export const metadata: Metadata = { title: "About" };

export default function About() {
  return (
    <div className="wrap py-12">
      <p className="font-semibold text-acc">About Rosenex</p>
      <h1 className="h-page mt-2 max-w-3xl">Founded in 2024. Built for public works.</h1>
      <p className="mt-4 max-w-3xl text-lg text-mut">
        Rosenex is a civil construction company based in San Diego, California, and a licensed Class A General Engineering Contractor. We serve
        private owners, municipal agencies, commercial clients, school districts and industrial clients, with a focus on quality workmanship,
        safety, regulatory compliance and dependable project delivery.
      </p>
      <p className="mt-3 max-w-3xl text-mut">
        Our license covers civil construction, drainage systems, concrete work, asphalt paving, grading, earthwork, fencing and site
        improvements. Irrigation and planting are included as incidental parts of civil and public works projects.
      </p>

      <h2 className="h-sec mt-12">What drives every project</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {VALUES.map((v) => (
          <div key={v.title} className="card"><h3 className="text-xl font-bold text-navy">{v.title}</h3><p className="mt-1 text-[15px] text-mut">{v.body}</p></div>
        ))}
      </div>

      <div className="mt-12 grid gap-8 md:grid-cols-2">
        <div>
          <h2 className="h-sec">Our credentials</h2>
          <table className="tbl mt-3"><tbody>
            {COMPANY.licenses.map((l) => (<tr key={l.value}><td>{l.label}</td><td className="num font-semibold">{l.value}</td></tr>))}
            <tr><td>Public works</td><td className="num font-semibold">Eligible · prevailing wage compliant</td></tr>
            <tr><td>Entity</td><td className="num font-semibold">S-Corporation</td></tr>
          </tbody></table>
        </div>
        <div>
          <h2 className="h-sec">NAICS codes</h2>
          <table className="tbl mt-3"><tbody>
            {COMPANY.naics.map((n) => (<tr key={n.code}><td className="font-semibold">{n.code}</td><td>{n.label}</td></tr>))}
          </tbody></table>
          <h2 className="h-sec mt-8">Project-ready coverage</h2>
          <p className="mt-2 text-mut">General liability, auto liability, workers&apos; compensation and umbrella coverage. Bid, performance and payment bonds. Certificates and bond forms available on request.</p>
        </div>
      </div>
    </div>
  );
}
