// Set theme before first paint so there is no flash of the wrong palette.
;(function () {
  try {
    var stored = localStorage.getItem('ytmm:theme')
    document.documentElement.dataset.theme = stored === 'dark' ? 'dark' : 'light'
    var palette = localStorage.getItem('ytmm:palette')
    document.documentElement.dataset.palette =
      palette === 'slate' || palette === 'terracotta' ? palette : 'sage'
  } catch {
    document.documentElement.dataset.theme = 'light'
    document.documentElement.dataset.palette = 'sage'
  }
})()
