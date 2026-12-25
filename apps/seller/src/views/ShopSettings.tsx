import { Alert, App, Button, Form, Input, Select } from "antd";
import { useState } from "react";
import { languageName, t, UI_LANGUAGES, type TextKey } from "../../../shared/i18n";
import { api, errorText, type Shop } from "../api";
import { useSession } from "../nav";
import { PageHeader } from "../ui";

type Values = Omit<Shop, "id" | "isSample" | "agentEnabled" | "proUntil">;

const POLICIES: { name: keyof Values; label: TextKey; placeholder: TextKey }[] = [
  { name: "deliveryPolicy", label: "s.set.delivery", placeholder: "s.set.deliveryHint" },
  { name: "paymentPolicy", label: "s.set.payment", placeholder: "s.set.paymentHint" },
  { name: "returnPolicy", label: "s.set.returns", placeholder: "s.set.returnsHint" },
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
          ownerLanguage: values.ownerLanguage,
        }),
      );
      void message.success(t("s.set.saved"));
    } catch (cause) {
      setError(errorText(cause));
    }
    setSaving(false);
  }

  return (
    <>
      <PageHeader title={t("s.nav.settings")} text={t("s.set.text")} />
      <Form layout="vertical" initialValues={shop} onFinish={save} style={{ maxWidth: 640 }}>
        <Form.Item label={t("s.set.name")} name="name" rules={[{ required: true, min: 2, message: t("s.set.enterName") }]}>
          <Input maxLength={80} />
        </Form.Item>
        <Form.Item label={t("s.prod.description")} name="description">
          <Input.TextArea rows={2} maxLength={600} />
        </Form.Item>
        <Form.Item label={t("s.set.location")} name="location">
          <Input maxLength={160} />
        </Form.Item>
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Form.Item label={t("s.set.phone")} name="phone">
            <Input type="tel" maxLength={40} />
          </Form.Item>
          <Form.Item label={t("s.set.hours")} name="openingHours">
            <Input maxLength={160} />
          </Form.Item>
        </div>
        <h2 className="mt-2 mb-3 border-t border-line pt-5 text-lg font-semibold">{t("s.set.policies")}</h2>
        {POLICIES.map((policy) => (
          <Form.Item key={policy.name} label={t(policy.label)} name={policy.name}>
            <Input.TextArea rows={2} maxLength={600} placeholder={t(policy.placeholder)} />
          </Form.Item>
        ))}
        <Form.Item label={t("s.set.language")} name="ownerLanguage">
          <Select
            options={[...UI_LANGUAGES, ...(UI_LANGUAGES.some((value) => value === shop.ownerLanguage) ? [] : [shop.ownerLanguage])].map((value) => ({
              value,
              label: languageName(value),
            }))}
          />
        </Form.Item>
        {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 16 }} />}
        <Button type="primary" htmlType="submit" loading={saving}>
          {t("s.set.save")}
        </Button>
      </Form>
    </>
  );
}
