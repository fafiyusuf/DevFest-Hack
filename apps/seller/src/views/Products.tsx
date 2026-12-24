import { Alert, App, Button, Drawer, Form, Input, InputNumber, Popconfirm, Select, Table, Upload, type TableProps } from "antd";
import { ImageUp, Minus, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useContext, useState } from "react";
import { capitalize, etb, isIllustrative, plural, shortSpecs } from "../../../shared/format";
import { useLoad } from "../../../shared/useLoad";
import { api, errorText, type Product, type ProductInput } from "../api";
import { SessionContext } from "../nav";
import { Empty, Loaded, PageHeader, SampleTag, StockTag, Thumb } from "../ui";

const STOCK = [
  { value: "yes", label: "Available" },
  { value: "unknown", label: "Not confirmed" },
  { value: "no", label: "Unavailable" },
];
const toStock = (available: boolean | null) => (available === null ? "unknown" : available ? "yes" : "no");
const fromStock = (value: string) => (value === "unknown" ? null : value === "yes");

type FormValues = Omit<ProductInput, "available" | "specs"> & {
  stock: string;
  cpu?: string;
  ramGb?: number | null;
  storageGb?: number | null;
  extra?: { name: string; value: string }[];
};

function toForm(product: Product): FormValues {
  const { cpu, ramGb, storageGb, ...rest } = product.specs;
  return {
    ...product,
    stock: toStock(product.available),
    cpu: cpu === undefined ? undefined : String(cpu),
    ramGb: ramGb === undefined ? null : Number(ramGb),
    storageGb: storageGb === undefined ? null : Number(storageGb),
    extra: Object.entries(rest).map(([name, value]) => ({ name, value: String(value) })),
  };
}

function toInput(values: FormValues): ProductInput {
  const specs: ProductInput["specs"] = {};
  if (values.cpu?.trim()) specs.cpu = values.cpu.trim();
  if (values.ramGb) specs.ramGb = values.ramGb;
  if (values.storageGb) specs.storageGb = values.storageGb;
  for (const item of values.extra ?? []) if (item?.name?.trim() && item.value?.trim()) specs[item.name.trim()] = item.value.trim();
  return {
    name: values.name,
    category: values.category,
    brand: values.brand || null,
    model: values.model || null,
    priceEtb: values.priceEtb,
    condition: values.condition,
    available: fromStock(values.stock),
    description: values.description || null,
    specs,
  };
}

function Editor({ product, onClose, onSaved }: { product: Product | null; onClose: () => void; onSaved: () => void }) {
  const { message } = App.useApp();
  const uploads = useContext(SessionContext)?.uploadsConfigured ?? false;
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // Set once a new product is stored, so retrying a failed photo does not create it twice.
  const [savedId, setSavedId] = useState(product?.id);

  async function save(values: FormValues) {
    setSaving(true);
    setError("");
    try {
      const input = toInput(values);
      const saved = savedId ? await api.updateProduct(savedId, input) : await api.createProduct(input);
      setSavedId(saved.id);
      onSaved();
      if (file) {
        await api.uploadImage(saved.id, file).catch((cause: unknown) => {
          throw new Error(`The product is saved, but the photo is not. ${errorText(cause)}`);
        });
        onSaved();
      }
      void message.success("Product saved");
      onClose();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setSaving(false);
    }
  }

  const initial: Partial<FormValues> = product ? toForm(product) : { category: "Laptop", condition: "used", stock: "yes" };
  return (
    <Drawer open onClose={onClose} title={product ? "Edit product" : "Add product"} size={520}>
      <Form layout="vertical" initialValues={initial} onFinish={save} scrollToFirstError>
        <Form.Item label="Name" name="name" rules={[{ required: true, min: 2, message: "Enter the product name" }]}>
          <Input maxLength={120} />
        </Form.Item>
        <div className="grid grid-cols-2 gap-x-4">
          <Form.Item label="Price in ETB" name="priceEtb" rules={[{ required: true, message: "Enter the price" }]}>
            <InputNumber min={1} max={1_000_000_000} precision={0} style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item label="Stock" name="stock">
            <Select options={STOCK} />
          </Form.Item>
          <Form.Item label="Category" name="category" rules={[{ required: true, min: 2, message: "Enter a category" }]}>
            <Input maxLength={60} />
          </Form.Item>
          <Form.Item label="Condition" name="condition">
            <Select options={["new", "used", "refurbished"].map((value) => ({ value, label: capitalize(value) }))} />
          </Form.Item>
          <Form.Item label="Brand" name="brand">
            <Input maxLength={60} />
          </Form.Item>
          <Form.Item label="Model" name="model">
            <Input maxLength={80} />
          </Form.Item>
        </div>

        <h3 className="mt-2 mb-3 border-t border-line pt-4 text-base font-semibold">Specifications</h3>
        <Form.Item label="Processor" name="cpu">
          <Input maxLength={120} />
        </Form.Item>
        <div className="grid grid-cols-2 gap-x-4">
          <Form.Item label="Memory (GB)" name="ramGb">
            <InputNumber min={1} max={4096} style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item label="Storage (GB)" name="storageGb">
            <InputNumber min={1} max={1_000_000} style={{ width: "100%" }} />
          </Form.Item>
        </div>
        <Form.List name="extra">
          {(fields, { add, remove }) => (
            <>
              {fields.map((field) => (
                <div key={field.key} className="flex gap-2">
                  <Form.Item name={[field.name, "name"]} style={{ flex: 1, marginBottom: 12 }}>
                    <Input aria-label="Specification name" placeholder="Screen size" maxLength={40} />
                  </Form.Item>
                  <Form.Item name={[field.name, "value"]} style={{ flex: 1, marginBottom: 12 }}>
                    <Input aria-label="Specification value" placeholder="14 inch" maxLength={120} />
                  </Form.Item>
                  <Button aria-label="Remove specification" icon={<Minus size={16} />} onClick={() => remove(field.name)} />
                </div>
              ))}
              {fields.length < 17 && (
                <Button icon={<Plus size={16} />} onClick={() => add()} style={{ marginBottom: 20 }}>
                  Add a specification
                </Button>
              )}
            </>
          )}
        </Form.List>

        <Form.Item label="Description" name="description" extra="Your AI agent can quote this to customers.">
          <Input.TextArea rows={4} maxLength={2000} />
        </Form.Item>

        <h3 className="mb-3 border-t border-line pt-4 text-base font-semibold">Photo</h3>
        <div className="mb-5 flex items-center gap-4">
          <Thumb product={{ name: product?.name ?? "New product", imageUrl: product?.imageUrl ?? null }} className="h-20 w-28" />
          <div>
            <Upload
              accept="image/jpeg,image/png,image/webp"
              maxCount={1}
              disabled={!uploads}
              beforeUpload={(picked) => {
                setFile(picked);
                return false;
              }}
              onRemove={() => setFile(null)}
            >
              <Button icon={<ImageUp size={16} />} disabled={!uploads}>
                Choose a photo
              </Button>
            </Upload>
            <p className="mt-1.5 text-sm text-muted">
              {uploads ? "JPEG, PNG or WebP, up to 5 MB." : "Photo upload is off until Cloudinary is set up on the server."}
            </p>
            {isIllustrative(product?.imageUrl ?? null) && <p className="text-sm text-muted">The current image is illustrative.</p>}
          </div>
        </div>
        {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} />}
        <Button type="primary" htmlType="submit" loading={saving} block>
          Save product
        </Button>
      </Form>
    </Drawer>
  );
}

export default function Products({ readOnly = false }: { readOnly?: boolean }) {
  const { message } = App.useApp();
  const products = useLoad(api.products, "products");
  const refreshCounts = useContext(SessionContext)?.refreshCounts;
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Product | "new" | null>(null);

  const refresh = () => {
    void products.reload();
    refreshCounts?.();
  };
  async function change(action: () => Promise<unknown>, done: string) {
    try {
      await action();
      void message.success(done);
    } catch (cause) {
      void message.error(errorText(cause));
    }
    refresh();
  }

  const columns: TableProps<Product>["columns"] = [
    {
      title: "Product",
      key: "name",
      width: 320,
      sorter: (a, b) => a.name.localeCompare(b.name),
      render: (_, product) => (
        <div className="flex items-center gap-3">
          <Thumb product={product} />
          <div className="min-w-0">
            <p className="font-semibold">{product.name}</p>
            <p className="text-sm text-muted">{shortSpecs(product.specs) || "No specifications"}</p>
            {product.isSample && <SampleTag />}
          </div>
        </div>
      ),
    },
    { title: "Price", key: "price", align: "right", sorter: (a, b) => a.priceEtb - b.priceEtb, render: (_, product) => <span className="font-semibold whitespace-nowrap">{etb(product.priceEtb)}</span> },
    { title: "Condition", key: "condition", render: (_, product) => capitalize(product.condition) },
    {
      title: "Stock",
      key: "stock",
      render: (_, product) =>
        readOnly ? (
          <StockTag available={product.available} />
        ) : (
          <Select
            aria-label={`Stock of ${product.name}`}
            value={toStock(product.available)}
            options={STOCK}
            onChange={(value) => change(() => api.updateProduct(product.id, { available: fromStock(value) }), "Stock updated")}
            style={{ width: 150 }}
          />
        ),
    },
    ...(readOnly
      ? []
      : [
          { title: "Interest", key: "interest", render: (_: unknown, product: Product) => <span className="whitespace-nowrap text-muted">{plural(product.requests, "request")}, {plural(product.enquiries, "chat")}</span> },
          {
            key: "actions",
            align: "right" as const,
            render: (_: unknown, product: Product) => (
              <div className="flex justify-end gap-1">
                <Button type="text" aria-label={`Edit ${product.name}`} icon={<Pencil size={17} />} onClick={() => setEditing(product)} />
                <Popconfirm
                  title="Delete this product?"
                  description="Shoppers will no longer see it. Past requests are kept."
                  okText="Delete"
                  okButtonProps={{ danger: true }}
                  onConfirm={() => change(() => api.deleteProduct(product.id), "Product deleted")}
                >
                  <Button type="text" danger aria-label={`Delete ${product.name}`} icon={<Trash2 size={17} />} />
                </Popconfirm>
              </div>
            ),
          },
        ]),
  ];

  return (
    <>
      <PageHeader title="Products" text="Changes show in the shopper app straight away.">
        {!readOnly && (
          <Button type="primary" icon={<Plus size={17} />} onClick={() => setEditing("new")}>
            Add product
          </Button>
        )}
      </PageHeader>
      <Loaded from={products}>
        {(rows) => (
          <>
            <Input
              allowClear
              aria-label="Search your products"
              placeholder="Search your products"
              prefix={<Search size={16} className="text-muted" />}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              style={{ maxWidth: 320, marginBottom: 16 }}
            />
            <div className="panel overflow-hidden">
              <Table<Product>
                columns={columns}
                dataSource={rows.filter((product) => product.name.toLowerCase().includes(query.trim().toLowerCase()))}
                rowKey="id"
                pagination={{ pageSize: 10, hideOnSinglePage: true }}
                scroll={{ x: 960 }}
                locale={{
                  emptyText: rows.length ? "No product matches your search." : <Empty title="No products yet" text="Add your first product so shoppers can find it." />,
                }}
              />
            </div>
          </>
        )}
      </Loaded>
      {editing && <Editor product={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={refresh} />}
    </>
  );
}
