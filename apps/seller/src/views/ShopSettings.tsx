import { Alert, App, Button, Form, Input } from "antd";
import { useState } from "react";
import { api, errorText, type Shop } from "../api";
import { useSession } from "../nav";
import { PageHeader } from "../ui";

type Values = Omit<Shop, "id" | "isSample" | "agentEnabled">;

const POLICIES: { name: keyof Values; label: string; placeholder: string }[] = [
  { name: "deliveryPolicy", label: "Delivery", placeholder: "Where you deliver, what it costs and how long it takes" },
  { name: "paymentPolicy", label: "Payment", placeholder: "How customers pay you after you confirm a request" },
  { name: "returnPolicy", label: "Returns and warranty", placeholder: "What happens if something is wrong with the product" },
];

export default function ShopSettings() {
  const { message } = App.useApp();
  const { shop, updateShop } = useSession();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save(values: Values) {
    setSaving(true);
    setError("");
    try {
      const text = (value: string | null | undefined) => value?.trim() || null;
      updateShop(
        await api.saveShop({
          name: values.name,
          location: text(values.location),
          description: text(values.description),
          phone: text(values.phone),
          openingHours: text(values.openingHours),
          deliveryPolicy: text(values.deliveryPolicy),
          paymentPolicy: text(values.paymentPolicy),
          returnPolicy: text(values.returnPolicy),
          agentEnabled: shop.agentEnabled,
        }),
      );
      void message.success("Shop details saved");
    } catch (cause) {
      setError(errorText(cause));
    }
    setSaving(false);
  }

  return (
    <>
      <PageHeader title="Shop Settings" text="Shoppers see your name, location and description. Your AI agent uses everything here to answer them." />
      <Form layout="vertical" initialValues={shop} onFinish={save} style={{ maxWidth: 640 }}>
        <Form.Item label="Shop name" name="name" rules={[{ required: true, min: 2, message: "Enter your shop name" }]}>
          <Input maxLength={80} />
        </Form.Item>
        <Form.Item label="Description" name="description">
          <Input.TextArea rows={2} maxLength={600} />
        </Form.Item>
        <Form.Item label="Location" name="location">
          <Input maxLength={160} />
        </Form.Item>
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Form.Item label="Phone" name="phone">
            <Input type="tel" maxLength={40} />
          </Form.Item>
          <Form.Item label="Opening hours" name="openingHours">
            <Input maxLength={160} />
          </Form.Item>
        </div>
        <h2 className="mt-2 mb-3 border-t border-line pt-5 text-lg font-semibold">Policies</h2>
        {POLICIES.map((policy) => (
          <Form.Item key={policy.name} label={policy.label} name={policy.name}>
            <Input.TextArea rows={2} maxLength={600} placeholder={policy.placeholder} />
          </Form.Item>
        ))}
        {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} />}
        <Button type="primary" htmlType="submit" loading={saving}>
          Save changes
        </Button>
      </Form>
    </>
  );
}
