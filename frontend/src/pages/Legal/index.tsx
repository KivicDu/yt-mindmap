import { t } from '../../lib/i18n'
import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'
import './Legal.css'

const CONTACT_EMAIL = import.meta.env.VITE_CONTACT_EMAIL || 'contact@ytmindmap.local'

const LEGAL_LINKS: Array<[string, string]> = [
  ['/privacy', 'Quyền riêng tư'],
  ['/terms', 'Điều khoản'],
  ['/contact', 'Liên hệ'],
]

interface LegalSection {
  id: string
  title: string
  body: ReactNode
}

function LegalShell({
  title,
  updated,
  intro,
  sections,
  toc = true,
}: {
  title: string
  updated: string
  intro: ReactNode
  sections: LegalSection[]
  toc?: boolean
}) {
  return (
    <div className="legal">
      <header className="legal-topbar">
        <div className="legal-topbar__inner">
          <Link className="legal-brand" to="/">
            <img src="/yt-mindmap-icon.png" alt="" width={30} height={30} aria-hidden="true" />
            <span>yt-mindmap</span>
          </Link>

          <nav className="legal-nav" aria-label={t("Trang pháp lý")}>
            {LEGAL_LINKS.map(([to, label]) => (
              <Link key={to} to={to}>
                {t(label)}
              </Link>
            ))}
          </nav>

          <Link className="legal-back" to="/">{t("← Về trang chủ")}</Link>
        </div>
      </header>

      <main className="legal-main">
        <article className="legal-doc">
          <header className="legal-head">
            <h1>{title}</h1>
            <p className="legal-updated">{t("Cập nhật lần cuối:")} {updated}</p>
          </header>

          <p className="legal-intro">{intro}</p>

          <div className={toc ? 'legal-grid' : 'legal-grid legal-grid--plain'}>
            {toc && (
              <nav className="legal-toc" aria-label={t("Trong trang này")}>
                <p className="legal-toc__label">{t("Trong trang này")}</p>
                <ol>
                  {sections.map((section) => (
                    <li key={section.id}>
                      <a href={`#${section.id}`}>{section.title}</a>
                    </li>
                  ))}
                </ol>
              </nav>
            )}

            <div className="legal-body">
              {sections.map((section) => (
                <section key={section.id} className="legal-section" aria-labelledby={section.id}>
                  <h2 id={section.id}>{section.title}</h2>
                  {section.body}
                </section>
              ))}
            </div>
          </div>
        </article>
      </main>

      <footer className="legal-footer">
        <div className="legal-footer__inner">
          <div className="legal-footer__sign">
            <Link className="legal-brand legal-brand--footer" to="/">
              <img src="/yt-mindmap-icon.png" alt="" width={26} height={26} aria-hidden="true" />
              <span>yt-mindmap</span>
            </Link>
            <p>© 2026 yt-mindmap.</p>
          </div>

          <nav className="legal-footer__links" aria-label={t("Liên kết pháp lý")}>
            {LEGAL_LINKS.map(([to, label]) => (
              <Link key={to} to={to}>
                {t(label)}
              </Link>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  )
}

export function PrivacyPage() {
  return (
    <LegalShell
      title={t("Chính sách quyền riêng tư")}
      updated="08/11/2026"
      intro={t("Đây là nội dung mẫu, không phải tư vấn pháp lý. Hãy nhờ người có chuyên môn rà soát trước khi dùng cho sản phẩm thật.")}
      sections={[
        {
          id: 'du-lieu-luu',
          title: t("Dữ liệu chúng tôi lưu"),
          body: (
            <ul>
              <li>{t("Email, tên hiển thị và phương thức đăng nhập của tài khoản.")}</li>
              <li>{t("Dự án, bản nháp, sơ đồ tư duy, ghi chú và nhãn ghim bạn tạo.")}</li>
              <li>{t("Danh sách email được mời vào dự án và vai trò tương ứng.")}</li>
              <li>{t("Nhật ký kỹ thuật tối thiểu để vận hành, bảo mật và chống lạm dụng.")}</li>
            </ul>
          ),
        },
        {
          id: 'muc-dich',
          title: t("Mục đích sử dụng"),
          body: (
            <p>
              {t("Dữ liệu được dùng để cung cấp tính năng sơ đồ tư duy, đồng bộ giữa các thiết bị, gửi email xác minh/đặt lại mật khẩu và bảo vệ dịch vụ khỏi lạm dụng. Chúng tôi không bán dữ liệu cá nhân.")}
            </p>
          ),
        },
        {
          id: 'ben-thu-ba',
          title: t("Bên thứ ba"),
          body: (
            <p>
              {t("Dịch vụ có thể dùng nhà cung cấp mô hình AI để tạo sơ đồ và nhà cung cấp email để gửi thông báo. Nội dung video và phần văn bản cần xử lý có thể được gửi tới các dịch vụ này để hoàn thành yêu cầu của bạn.")}
            </p>
          ),
        },
        {
          id: 'luu-tru',
          title: t("Lưu trữ và xoá"),
          body: (
            <p>
              {t("Bạn có thể xoá tài khoản trong phần Cài đặt. Khi xác nhận, dự án, bản nháp, token đăng nhập và lời mời chia sẻ gắn với email của bạn sẽ bị xoá vĩnh viễn. Một số bản ghi kỹ thuật ẩn danh có thể được giữ lại trong thời gian ngắn để điều tra sự cố.")}
            </p>
          ),
        },
        {
          id: 'quyen',
          title: t("Quyền của bạn"),
          body: (
            <p>
              {t("Bạn có thể cập nhật hồ sơ, đổi email, đổi mật khẩu hoặc xoá tài khoản bất cứ lúc nào. Nếu cần hỗ trợ thêm, liên hệ")}{' '}
              <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
            </p>
          ),
        },
      ]}
    />
  )
}

export function TermsPage() {
  return (
    <LegalShell
      title={t("Điều khoản sử dụng")}
      updated="08/11/2026"
      intro={t("Đây là nội dung mẫu, không phải tư vấn pháp lý. Hãy điều chỉnh cho phù hợp với mô hình vận hành thực tế của bạn.")}
      sections={[
        {
          id: 'tai-khoan',
          title: t("1. Tài khoản"),
          body: (
            <p>
              {t("Bạn chịu trách nhiệm bảo mật thông tin đăng nhập và mọi hoạt động diễn ra dưới tài khoản của mình. Không chia sẻ tài khoản cho người khác dùng thay.")}
            </p>
          ),
        },
        {
          id: 'noi-dung-tai-len',
          title: t("2. Nội dung bạn tải lên"),
          body: (
            <p>
              {t("Bạn chỉ nên xử lý video và tài liệu mà mình có quyền sử dụng. Bạn giữ quyền sở hữu với nội dung của mình; chúng tôi chỉ xử lý nội dung đó để cung cấp tính năng bạn yêu cầu.")}
            </p>
          ),
        },
        {
          id: 'su-dung-hop-ly',
          title: t("3. Sử dụng hợp lý"),
          body: (
            <ul>
              <li>{t("Không dùng dịch vụ để phát tán nội dung vi phạm pháp luật.")}</li>
              <li>{t("Không tìm cách vượt giới hạn, dò quét hoặc gây quá tải hệ thống.")}</li>
              <li>{t("Không thu thập dữ liệu của người dùng khác khi chưa được phép.")}</li>
            </ul>
          ),
        },
        {
          id: 'gioi-han-trach-nhiem',
          title: t("4. Giới hạn trách nhiệm"),
          body: (
            <p>
              {t("Sơ đồ tư duy do AI tạo có thể sai hoặc thiếu. Hãy kiểm chứng lại với nguồn gốc trước khi dùng cho quyết định quan trọng. Dịch vụ được cung cấp “nguyên trạng” và có thể tạm ngừng để bảo trì.")}
            </p>
          ),
        },
        {
          id: 'thay-doi-dieu-khoan',
          title: t("5. Thay đổi điều khoản"),
          body: (
            <p>
              {t("Khi có thay đổi quan trọng, chúng tôi sẽ thông báo qua email hoặc trên trang này. Việc tiếp tục dùng dịch vụ sau thời điểm cập nhật đồng nghĩa bạn chấp nhận nội dung mới.")}
            </p>
          ),
        },
        {
          id: 'lien-he',
          title: t("6. Liên hệ"),
          body: (
            <p>
              {t("Câu hỏi về điều khoản:")} <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
            </p>
          ),
        },
      ]}
    />
  )
}

export function ContactPage() {
  return (
    <LegalShell
      title={t("Liên hệ")}
      updated="08/11/2026"
      toc={false}
      intro={t("Có câu hỏi, báo lỗi hoặc cần hỗ trợ tài khoản? Gửi email tới địa chỉ dưới đây.")}
      sections={[
        {
          id: 'email-ho-tro',
          title: t("Email hỗ trợ"),
          body: (
            <>
              <a className="legal-contact__value" href={`mailto:${CONTACT_EMAIL}`}>
                {CONTACT_EMAIL}
              </a>
              <p>{t("Chúng tôi cố gắng phản hồi trong vòng 2–3 ngày làm việc.")}</p>
            </>
          ),
        },
        {
          id: 'bao-loi',
          title: t("Báo lỗi"),
          body: (
            <p>
              {t("Khi báo lỗi, hãy kèm đường dẫn trang và thời điểm xảy ra để việc điều tra nhanh hơn.")}
            </p>
          ),
        },
        {
          id: 'truoc-khi-gui',
          title: t("Trước khi gửi email"),
          body: (
            <ul>
              <li>{t("Kiểm tra hộp thư spam nếu chưa nhận được email xác minh hoặc đặt lại mật khẩu.")}</li>
              <li>{t("Thử tải lại trang và đăng nhập lại nếu gặp lỗi phiên.")}</li>
              <li>{t("Không gửi mật khẩu hoặc mã xác thực qua email.")}</li>
            </ul>
          ),
        },
      ]}
    />
  )
}
