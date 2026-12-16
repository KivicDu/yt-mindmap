import { t } from '../../lib/i18n'
import { ApiError, errorCode } from '../../lib/api'

const PROVIDER_NAMES: Record<string, string> = {
  google: 'Google',
  github: 'GitHub',
}

/** Turn an API failure into one sentence a reader can act on. */
export function authErrorMessage(error: unknown, mode: 'login' | 'register'): string {
  const code = errorCode(error)

  if (code === 'invalid_credentials') return t("Email hoặc mật khẩu chưa đúng.")
  if (code === 'email_taken') return t("Email này đã có tài khoản — hãy đăng nhập thay vì đăng ký lại.")
  if (code === 'missing_refresh_token' || code === 'invalid_refresh_token')
    return t("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.")

  if (error instanceof ApiError && error.status === 422) {
    return mode === 'register'
      ? t("Thông tin chưa hợp lệ: mật khẩu cần ít nhất 8 ký tự và tên hiển thị không được để trống.")
      : t("Email hoặc mật khẩu chưa hợp lệ.")
  }

  if (error instanceof TypeError) {
    return t("Không kết nối được máy chủ. Kiểm tra backend đang chạy ở cổng 8001 nhé.")
  }

  return mode === 'register' ? t("Đăng ký chưa thành công, thử lại giúp mình.") : t("Đăng nhập chưa thành công, thử lại giúp mình.")
}

/**
 * Explain why the OAuth redirect came back to /login with `?error=...`.
 * The API never shows a raw provider error, only these short codes.
 */
export function oauthErrorMessage(error: string | null, provider: string | null): string {
  if (!error) return ''
  const name = PROVIDER_NAMES[provider ?? ''] ?? t("nhà cung cấp")

  switch (error) {
    case 'oauth_not_configured':
      return t("Đăng nhập bằng {0} chưa được cấu hình trên máy chủ này.", { 0: name })
    case 'oauth_denied':
      return t("Bạn đã huỷ đăng nhập bằng {0}. Có thể thử lại bất cứ lúc nào.", { 0: name })
    case 'oauth_state_mismatch':
      return t("Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Thử lại giúp mình nhé.")
    case 'oauth_callback_missing_code':
      return t("Đăng nhập bằng {0} không hoàn tất được. Thử lại nhé.", { 0: name })
    case 'email_unavailable':
      return t("{0} không trả về email đã xác minh nên chưa thể tạo tài khoản. Hãy đăng ký bằng email thay thế.", { 0: name })
    case 'email_unverified':
      return t("Email từ {0} chưa được xác minh nên chưa thể dùng để đăng nhập.", { 0: name })
    case 'oauth_email_conflict':
      return t("Email này đã có tài khoản local chưa xác minh. Hãy đặt lại mật khẩu qua email đó trước khi liên kết, hoặc dùng email khác.")
    default:
      return t("Đăng nhập bằng {0} chưa thành công. Thử lại giúp mình nhé.", { 0: name })
  }
}
