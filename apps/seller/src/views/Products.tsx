import { Alert, App, Button, Drawer, Form, Input, InputNumber, Popconfirm, Select, Table, Upload, type TableProps } from "antd";
import { ImageUp, Minus, Pencil, Plus, RefreshCw, Search, Send, Trash2 } from "lucide-react";
import { useContext, useState } from "react";
import { conditionLabel, etb, isIllustrative, shortSpecs } from "../../../shared/format";
import { t } from "../../../shared/i18n";
import { specsOf } from "../../../shared/types";
import { useLoad } from "../../../shared/useLoad";
import { api, errorText, type ImportCandidate, type Product, type ProductInput } from "../api";
import { href, SessionContext } from "../nav";
import { Empty, Loaded, PageHeader, SampleTag, StockTag, Thumb } from "../ui";

const stockOptions = () => [
  { value: "yes", label: t("stock.yes") },
  { value: "unknown", label: t("s.stock.unknown") },
  { value: "no", label: t("stock.no") },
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

/** What the post says replaces what is listed. What it does not say stays as it was, or empty. */
function fromPost(post: ImportCandidate, product: Product | null): Partial<FormValues> {
  const { cpu: _cpu, ramGb: _ramGb, storageGb: _storageGb, moreSpecs: _more, isProduct: _isProduct, ...stated } = post.fields;
  const known = Object.fromEntries(Object.entries(stated).filter(([, value]) => value !== null)) as Partial<Product>;
  return toForm({ ...product, ...known, available: known.available ?? null, specs: { ...product?.specs, ...specsOf(post.fields) } } as Product);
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
    minPriceEtb: values.minPriceEtb ?? null,
    condition: values.condition,
    available: fromStock(values.stock),
    description: values.description || null,
    specs,
  };
}

/** With a `post`, saving turns that channel post into the listing. */
export function Editor({ product, post, onClose, onSaved }: { product: Product | null; post?: ImportCandidate; onClose: () => void; onSaved: () => void }) {
  const { message } = App.useApp();
  const uploads = useContext(SessionContext)?.uploadsConfigured ?? false;
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // Set once a new product is stored, so retrying a failed photo does not create it twice.
  const [savedId, setSavedId] = useState(post ? undefined : product?.id);

  async function save(values: FormValues) {
    setSaving(true);
    setError("");
    try {
      const input = toInput(values);
      const saved = savedId ? await api.updateProduct(savedId, input) : post ? await api.publishImport(post.id, input) : await api.createProduct(input);
      setSavedId(saved.id);
      onSaved();
      if (file) {
        await api.uploadImage(saved.id, file).catch((cause: unknown) => {
          throw new Error(t("s.prod.photoNotSaved", { error: errorText(cause) }));
        });
        onSaved();
      }
      void message.success(t("s.prod.saved"));
      onClose();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setSaving(false);
    }
  }

  const initial: Partial<FormValues> = post ? fromPost(post, product) : product ? toForm(product) : { category: "Laptop", condition: "used", stock: "unknown" };
  return (
    <Drawer open onClose={onClose} title={t(post ? "sell.review" : product ? "s.prod.edit" : "s.prod.add")} size={520}>
      {post && <p className="mb-4 max-h-44 overflow-y-auto rounded-control bg-forest-tint px-3 py-2.5 whitespace-pre-wrap">{post.text}</p>}
      <Form layout="vertical" initialValues={initial} onFinish={save} scrollToFirstError>
        <Form.Item label={t("field.name")} name="name" rules={[{ required: true, min: 2, message: t("s.prod.enterName") }]}>
          <Input maxLength={120} />
        </Form.Item>
        <div className="grid grid-cols-2 gap-x-4">
          <Form.Item label={t("s.prod.price")} name="priceEtb" rules={[{ required: true, message: t("s.prod.enterPrice") }]}>
            <InputNumber min={1} max={1_000_000_000} precision={0} style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item label={t("s.prod.stock")} name="stock">
            <Select options={stockOptions()} />
          </Form.Item>
          <Form.Item label={t("s.prod.category")} name="category" rules={[{ required: true, min: 2, message: t("s.prod.enterCategory") }]}>
            <Input maxLength={60} />
          </Form.Item>
          <Form.Item label={t("field.condition")} name="condition" rules={[{ required: true, message: t("sell.choose") }]}>
            <Select options={["new", "used", "refurbished"].map((value) => ({ value, label: conditionLabel(value) }))} />
          </Form.Item>
          <Form.Item label={t("field.brand")} name="brand">
            <Input maxLength={60} />
          </Form.Item>
          <Form.Item label={t("field.model")} name="model">
            <Input maxLength={80} />
          </Form.Item>
        </div>

        <Form.Item
          label={t("s.prod.minPrice")}
          name="minPriceEtb"
          extra={t("s.prod.minPriceHint")}
          dependencies={["priceEtb"]}
          rules={[({ getFieldValue }) => ({ validator: (_rule, value?: number | null) => (value && value >= getFieldValue("priceEtb") ? Promise.reject(new Error(t("s.prod.minPriceHigh"))) : Promise.resolve()) })]}
        >
          <InputNumber min={1} max={1_000_000_000} precision={0} style={{ width: "100%" }} />
        </Form.Item>

        <h3 className="mt-2 mb-3 border-t border-line pt-4 text-base font-semibold">{t("product.specs")}</h3>
        <Form.Item label={t("field.cpu")} name="cpu">
          <Input maxLength={120} />
        </Form.Item>
        <div className="grid grid-cols-2 gap-x-4">
          <Form.Item label={`${t("field.ram")}, GB`} name="ramGb">
            <InputNumber min={1} max={4096} style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item label={`${t("field.storage")}, GB`} name="storageGb">
            <InputNumber min={1} max={1_000_000} style={{ width: "100%" }} />
          </Form.Item>
        </div>
        <Form.List name="extra">
          {(fields, { add, remove }) => (
            <>
              {fields.map((field) => (
                <div key={field.key} className="flex gap-2">
                  <Form.Item name={[field.name, "name"]} style={{ flex: 1, marginBottom: 12 }}>
                    <Input aria-label={t("s.prod.specName")} placeholder={t("s.prod.specNameHint")} maxLength={40} />
                  </Form.Item>
                  <Form.Item name={[field.name, "value"]} style={{ flex: 1, marginBottom: 12 }}>
                    <Input aria-label={t("s.prod.specValue")} placeholder={t("s.prod.specValueHint")} maxLength={120} />
                  </Form.Item>
                  <Button aria-label={t("s.prod.removeSpec")} icon={<Minus size={16} />} onClick={() => remove(field.name)} />
                </div>
              ))}
              {fields.length < 17 && (
                <Button icon={<Plus size={16} />} onClick={() => add()} style={{ marginBottom: 20 }}>
                  {t("s.prod.addSpec")}
                </Button>
              )}
            </>
          )}
        </Form.List>

        <Form.Item label={t("s.prod.description")} name="description" extra={t("s.prod.descriptionHint")}>
          <Input.TextArea rows={4} maxLength={2000} />
        </Form.Item>

        <h3 className="mb-3 border-t border-line pt-4 text-base font-semibold">{t("s.prod.photo")}</h3>
        <div className="mb-5 flex items-center gap-4">
          <Thumb product={{ name: product?.name ?? t("s.prod.product"), imageUrl: post?.photoUrl ?? product?.imageUrl ?? null }} className="h-20 w-28" />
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
                {t("s.prod.choosePhoto")}
              </Button>
            </Upload>
            <p className="mt-1.5 text-sm text-muted">
              {t(uploads ? "s.prod.photoHint" : "s.prod.photoOff")}
            </p>
            {isIllustrative(product?.imageUrl ?? null) && <p className="text-sm text-muted">{t("common.illustrative")}</p>}
          </div>
        </div>
        {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} />}
        <Button type="primary" htmlType="submit" loading={saving} block>
          {t("s.prod.save")}
        </Button>
      </Form>
    </Drawer>
  );
}

export default function Products({ readOnly = false }: { readOnly?: boolean }) {
  const { message } = App.useApp();
  const products = useLoad(api.products, "products", 10_000);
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
      title: t("s.prod.product"),
      key: "name",
      width: 320,
      sorter: (a, b) => a.name.localeCompare(b.name),
      render: (_, product) => (
        <div className="flex items-center gap-3">
          <Thumb product={product} />
          <div className="min-w-0">
            <p className="font-semibold">{product.name}</p>
            <p className="text-sm text-muted">{shortSpecs(product.specs) || t("s.prod.noSpecs")}</p>
            {product.isSample && <SampleTag />}
            {product.embeddingStatus && product.embeddingStatus !== "ready" && (
              <Button size="small" icon={<RefreshCw size={14} />} onClick={() => change(() => api.reindex(product.id), t("s.prod.indexed"))}>
                {t("s.prod.notIndexed")}. {t("common.retry")}
              </Button>
            )}
          </div>
        </div>
      ),
    },
    { title: t("field.price"), key: "price", align: "right", sorter: (a, b) => a.priceEtb - b.priceEtb, render: (_, product) => <span className="font-semibold whitespace-nowrap">{etb(product.priceEtb)}</span> },
    { title: t("field.condition"), key: "condition", render: (_, product) => conditionLabel(product.condition) },
    {
      title: t("s.prod.stock"),
      key: "stock",
      render: (_, product) =>
        readOnly ? (
          <StockTag available={product.available} />
        ) : (
          <Select
            aria-label={t("s.prod.stockOf", { name: product.name })}
            value={toStock(product.available)}
            options={stockOptions()}
            onChange={(value) => change(() => api.updateProduct(product.id, { available: fromStock(value) }), t("s.prod.stockUpdated"))}
            style={{ width: 150 }}
          />
        ),
    },
    ...(readOnly
      ? []
      : [
          { title: t("s.prod.interest"), key: "interest", render: (_: unknown, product: Product) => <span className="whitespace-nowrap text-muted">{t("s.prod.interestText", { requests: product.requests, chats: product.enquiries })}</span> },
          {
            key: "actions",
            align: "right" as const,
            render: (_: unknown, product: Product) => (
              <div className="flex justify-end gap-1">
                <Button type="text" aria-label={t("s.prod.editName", { name: product.name })} icon={<Pencil size={17} />} onClick={() => setEditing(product)} />
                <Popconfirm
                  title={t("s.prod.deleteTitle")}
                  description={t("s.prod.deleteText")}
                  okText={t("s.prod.delete")} cancelText={t("bot.cancel")}
                  okButtonProps={{ danger: true }}
                  onConfirm={() => change(() => api.deleteProduct(product.id), t("s.prod.deleted"))}
                >
                  <Button type="text" danger aria-label={t("s.prod.deleteName", { name: product.name })} icon={<Trash2 size={17} />} />
                </Popconfirm>
              </div>
            ),
          },
        ]),
  ];

  return (
    <>
      <PageHeader title={t("s.nav.products")} text={t("s.prod.text")}>
        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            <Button icon={<Send size={16} />} href={href("import")}>
              {t("s.imp.title")}
            </Button>
            <Button type="primary" icon={<Plus size={17} />} onClick={() => setEditing("new")}>
              {t("s.prod.add")}
            </Button>
          </div>
        )}
      </PageHeader>
      <Loaded from={products}>
        {(rows) => (
          <>
            <Input
              allowClear
              aria-label={t("s.prod.search")}
              placeholder={t("s.prod.search")}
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
                  emptyText: rows.length ? t("s.prod.noMatch") : <Empty title={t("s.prod.none")} text={t("s.prod.noneText")} />,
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
