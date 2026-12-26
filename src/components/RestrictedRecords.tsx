export default function RestrictedRecords({ title, detail }: { title: string; detail: string }) {
  return (
    <div>
      <h1 className="h-page">{title}</h1>
      <p className="mt-3 max-w-2xl text-[15px] text-mut">{detail}</p>
    </div>
  );
}
