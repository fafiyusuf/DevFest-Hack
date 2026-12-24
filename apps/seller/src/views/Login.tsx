import { Alert, Button, Form, Input } from "antd";
import { useState, type ReactNode } from "react";
import { t } from "../../../shared/i18n";
import { api, errorText } from "../api";

export default function Login({ onSignedIn, picker, notice }: { onSignedIn: () => void; picker: ReactNode; notice?: string }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit({ email, password }: { email: string; password: string }) {
    setBusy(true);
    setError("");
    try {
      await api.login(email, password);
      onSignedIn();
    } catch (cause) {
      setError(errorText(cause));
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="flex flex-col bg-forest-deep text-ivory">
        <div className="flex flex-1 flex-col justify-between gap-8 px-6 py-8 lg:px-12 lg:py-12">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[17px] font-bold">
              Gebeya Mini App <span className="ml-1 text-sm font-medium opacity-80" lang="am">ገበያ</span>
            </p>
            {picker}
          </div>
          <div className="max-w-md">
            <p className="text-2xl leading-snug font-semibold text-balance lg:text-3xl">{t("s.login.headline")}</p>
            <p className="mt-3 opacity-85">
              {t("s.login.text")}
            </p>
          </div>
        </div>
        <div className="tibeb" />
      </div>
      <main className="flex items-center justify-center px-6 py-10">
        <div className="w-full max-w-sm">
          <h1 className="text-2xl font-semibold">{t("s.login.title")}</h1>
          <Form layout="vertical" requiredMark={false} onFinish={submit} className="mt-6">
            <Form.Item label={t("s.login.email")} name="email" rules={[{ required: true, message: t("s.login.enterEmail") }]}>
              <Input type="email" autoComplete="username" />
            </Form.Item>
            <Form.Item label={t("s.login.password")} name="password" rules={[{ required: true, message: t("s.login.enterPassword") }]}>
              <Input.Password autoComplete="current-password" />
            </Form.Item>
            {(error || notice) && <Alert type="error" showIcon title={error || notice} style={{ marginBottom: 16 }} />}
            <Button type="primary" htmlType="submit" block loading={busy}>
              {t("s.login.button")}
            </Button>
          </Form>
        </div>
      </main>
    </div>
  );
}
