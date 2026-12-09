import { t } from '../../lib/i18n'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { accountErrorMessage, validateNewPassword } from '../../lib/account'
import AccountShell from '../Account/AccountShell'

function ResetPassword() {
  const [params] = useSearchParams()
  const { resetPassword } = useAuth()
  const token = params.get('token')

  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [pending, setPending] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState(
    token ? '' : t("Link đặt lại thiếu token. Hãy mở lại link trong email hoặc yêu cầu link mới."),
  )

  if (!token) {
    return (
      <AccountShell eyebrow={t("Đặt lại mật khẩu")} title={t("Link chưa đầy đủ")} tone="error">
        <p className="account-text">{error}</p>
        <div className="account-actions">
          <Link className="account-cta" to="/forgot-password">
            {t("Yêu cầu link mới")}
          </Link>
          <Link className="account-cta account-cta--ghost" to="/login">
            {t("Về trang đăng nhập")}
          </Link>
        </div>
      </AccountShell>
    )
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (pending) return

    const problem = validateNewPassword(next, confirm)
    if (problem) {
      setError(problem)
      return
    }

    setPending(true)
    setError('')
    try {
      await resetPassword(token, next)
      setDone(true)
    } catch (caught) {
      setError(accountErrorMessage(caught))
    } finally {
      setPending(false)
    }
  }

  if (done) {
    return (
      <AccountShell eyebrow={t("Đặt lại mật khẩu")} title={t("Mật khẩu đã được đặt lại")} tone="ok">
        <p className="account-text">
          {t("Đăng nhập bằng mật khẩu mới. Mọi phiên đăng nhập cũ đã bị thu hồi.")}
        </p>
        <div className="account-actions">
          <Link className="account-cta" to="/login">
            {t("Đăng nhập")}
          </Link>
          <Link className="account-cta account-cta--ghost" to="/">
            {t("Về trang chủ")}
          </Link>
        </div>
      </AccountShell>
    )
  }

  return (
    <AccountShell eyebrow={t("Đặt lại mật khẩu")} title={t("Chọn mật khẩu mới")}>
      <p className="account-text">
        {t("Mật khẩu cần ít nhất 8 ký tự. Sau khi lưu, mọi thiết bị khác sẽ đăng xuất.")}
      </p>

      <form className="account-form" onSubmit={(event) => void submit(event)} noValidate>
        <label className="account-field">
          <span>{t("Mật khẩu mới")}</span>
          <input
            type="password"
            autoComplete="new-password"
            required
            value={next}
            onChange={(event) => {
              setNext(event.target.value)
              setError('')
            }}
          />
        </label>
        <label className="account-field">
          <span>{t("Nhập lại mật khẩu mới")}</span>
          <input
            type="password"
            autoComplete="new-password"
            required
            value={confirm}
            onChange={(event) => {
              setConfirm(event.target.value)
              setError('')
            }}
          />
        </label>

        {error && <p className="account-feedback account-feedback--error">{error}</p>}

        <div className="account-actions">
          <button className="account-cta" type="submit" disabled={pending}>
            {pending ? t("Đang lưu…") : t("Đặt lại mật khẩu")}
          </button>
          <Link className="account-cta account-cta--ghost" to="/login">
            {t("Quay lại")}
          </Link>
        </div>
      </form>
    </AccountShell>
  )
}

export default ResetPassword
