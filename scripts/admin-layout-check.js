(() => {
  const header = document.querySelector('.admin-topbar');
  const label = Array.from(document.querySelectorAll('[title]')).find((node) => node.title === 'Confirmed Bookings');
  return { path: location.pathname, width: innerWidth, theme: document.documentElement.dataset.theme, documentWidth: document.documentElement.scrollWidth, horizontalOverflow: document.documentElement.scrollWidth > innerWidth, headerBackground: header && getComputedStyle(header).backgroundColor, headerZIndex: header && getComputedStyle(header).zIndex, confirmedLabelFits: !label || label.scrollWidth <= label.clientWidth, mobileCards: document.querySelectorAll('.md\\:hidden article').length, overflowElements: Array.from(document.querySelectorAll('main *')).filter((node) => node.getBoundingClientRect().right > innerWidth + 1).slice(0, 12).map((node) => ({ tag: node.tagName, class: node.getAttribute('class'), width: node.getBoundingClientRect().width })) };
})();
