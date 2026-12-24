import { useEffect, useState } from "react";
import { Alert, Card, Image, Table, Tag, Typography, type TableProps } from "antd";
import { getProducts, type Product } from "./products";

const columns: TableProps<Product>["columns"] = [
  {
    title: "Image",
    dataIndex: "imageUrl",
    key: "imageUrl",
    render: (_value: unknown, product: Product) =>
      product.imageUrl ? (
        <div className="flex flex-col items-start gap-1">
          <Image
            src={product.imageUrl}
            alt={product.isSample ? `Illustrative image for ${product.name}` : product.name}
            width={68}
            height={52}
            className="rounded object-cover"
            preview={false}
          />
          {product.isSample && <span className="text-[10px] text-slate-500">Illustrative</span>}
        </div>
      ) : (
        <Typography.Text type="secondary">No image</Typography.Text>
      ),
  },
  {
    title: "Product",
    dataIndex: "name",
    key: "name",
    render: (_value: unknown, product: Product) => (
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{product.name}</span>
        {product.isSample && <Tag color="gold">Sample data</Tag>}
      </div>
    ),
  },
  { title: "Shop", dataIndex: ["shop", "name"], key: "shop" },
  {
    title: "Price",
    dataIndex: "priceEtb",
    key: "priceEtb",
    align: "right",
    render: (_value: unknown, product: Product) => `${product.priceEtb.toLocaleString()} ETB`,
  },
  {
    title: "Condition",
    dataIndex: "condition",
    key: "condition",
    render: (_value: unknown, product: Product) => <span className="capitalize">{product.condition}</span>,
  },
  {
    title: "Availability",
    dataIndex: "available",
    key: "available",
    render: (_value: unknown, product: Product) =>
      product.available === null ? (
        <Tag>Unknown</Tag>
      ) : product.available ? (
        <Tag color="green">Available</Tag>
      ) : (
        <Tag color="red">Unavailable</Tag>
      ),
  },
];

export default function App() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    getProducts(controller.signal)
      .then(setProducts)
      .catch((cause: unknown) => {
        if (cause instanceof Error && cause.name !== "AbortError") setError("Could not load products. Please try again.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-6xl px-4 py-8">
        <header className="mb-6">
          <p className="text-sm font-semibold tracking-widest text-violet-700 uppercase">Gebeya AI</p>
          <h1 className="mt-2 text-3xl font-bold">Seller dashboard</h1>
          <Typography.Text type="secondary">Product listings · Read only</Typography.Text>
          {new URLSearchParams(window.location.search).has("demo") && (
            <p className="mt-2 text-sm font-medium text-amber-800">Offline sample preview</p>
          )}
        </header>

        {error && <Alert type="error" showIcon message={error} className="mb-4" />}
        <Card title="Products" extra={<Typography.Text type="secondary">{products.length} listings</Typography.Text>}>
          <Table<Product>
            columns={columns}
            dataSource={products}
            rowKey="id"
            loading={loading}
            locale={{ emptyText: "No products found." }}
            pagination={{ pageSize: 8, hideOnSinglePage: true }}
            scroll={{ x: 850 }}
          />
        </Card>
        <footer className="pt-8 text-center text-xs text-slate-500">Built by Divas</footer>
      </div>
    </main>
  );
}
