export const clientScript = `
(function () {
  'use strict';

  function read(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  function write(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (error) {
      return;
    }
  }

  function rowList() {
    return document.querySelector('[data-rows]');
  }

  function rows() {
    var list = rowList();
    if (list === null) {
      return [];
    }
    return Array.prototype.slice.call(list.children).filter(function (element) {
      return element.classList && element.classList.contains('row');
    });
  }

  function isStopped(row) {
    return row.classList.contains('inactive');
  }

  function nameOf(row) {
    return (row.getAttribute('data-name') || '').toLowerCase();
  }

  function valueOf(row, attribute) {
    return row.getAttribute(attribute) || '';
  }

  function numberAttr(row, attribute) {
    return parseFloat(row.getAttribute(attribute) || '0') || 0;
  }

  function updateThemeButton(theme) {
    var button = document.querySelector('[data-theme-toggle]');
    if (button === null) {
      return;
    }
    button.textContent = theme === 'dark' ? '\\u2600' : '\\u263e';
    button.setAttribute(
      'aria-label',
      theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
    );
  }

  function applyTheme(theme) {
    if (theme === 'light' || theme === 'dark') {
      document.documentElement.setAttribute('data-theme', theme);
    }
    updateThemeButton(theme);
  }

  function currentTheme() {
    var chosen = document.documentElement.getAttribute('data-theme');
    if (chosen === 'light' || chosen === 'dark') {
      return chosen;
    }
    if (
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    ) {
      return 'dark';
    }
    return 'light';
  }

  function applyPeriod(period) {
    document.querySelectorAll('[data-monthly][data-yearly]').forEach(function (node) {
      var text =
        period === 'yearly'
          ? node.getAttribute('data-yearly')
          : node.getAttribute('data-monthly');
      if (text !== null) {
        node.textContent = text;
      }
    });
    document.querySelectorAll('[data-period]').forEach(function (button) {
      var active = button.getAttribute('data-period') === period;
      if (active) {
        button.classList.add('active');
      } else {
        button.classList.remove('active');
      }
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function applyFilters() {
    var search = document.querySelector('[data-control="search"]');
    var status = document.querySelector('[data-control="status"]');
    var chip = document.querySelector('.chip.active');
    var query = search === null ? '' : String(search.value).toLowerCase();
    var statusValue = status === null ? 'all' : status.value;
    var category =
      chip === null ? 'all' : chip.getAttribute('data-category') || 'all';

    rows().forEach(function (row) {
      var name = nameOf(row);
      var searchCategory = (
        row.getAttribute('data-search-category') || ''
      ).toLowerCase();
      var matchesSearch =
        query === '' ||
        name.indexOf(query) !== -1 ||
        searchCategory.indexOf(query) !== -1;
      var matchesStatus =
        statusValue === 'all' ||
        row.getAttribute('data-status') === statusValue;
      var matchesCategory =
        category === 'all' || row.getAttribute('data-category') === category;
      row.hidden = !(matchesSearch && matchesStatus && matchesCategory);
    });
  }

  function sortRows() {
    var select = document.querySelector('[data-control="sort"]');
    var mode = select === null ? 'next' : select.value;
    var list = rowList();
    if (list === null) {
      return;
    }
    var sorted = rows().sort(function (a, b) {
      var stopped = Number(isStopped(a)) - Number(isStopped(b));
      if (stopped !== 0) {
        return stopped;
      }
      if (mode === 'price') {
        return (
          numberAttr(b, 'data-price') - numberAttr(a, 'data-price') ||
          nameOf(a).localeCompare(nameOf(b))
        );
      }
      if (mode === 'monthly') {
        return (
          numberAttr(b, 'data-monthly') - numberAttr(a, 'data-monthly') ||
          nameOf(a).localeCompare(nameOf(b))
        );
      }
      if (mode === 'name') {
        return nameOf(a).localeCompare(nameOf(b));
      }
      return (
        valueOf(a, 'data-next').localeCompare(valueOf(b, 'data-next')) ||
        nameOf(a).localeCompare(nameOf(b))
      );
    });
    sorted.forEach(function (row) {
      list.appendChild(row);
    });
  }

  function init() {
    document.querySelectorAll('[data-control]').forEach(function (control) {
      control.removeAttribute('hidden');
    });

    var period = read('subtrack.period');
    if (period !== 'monthly' && period !== 'yearly') {
      period = 'monthly';
    }
    applyPeriod(period);

    var savedTheme = read('subtrack.theme');
    if (savedTheme === 'light' || savedTheme === 'dark') {
      applyTheme(savedTheme);
    } else {
      updateThemeButton(currentTheme());
    }

    var search = document.querySelector('[data-control="search"]');
    if (search !== null) {
      search.addEventListener('input', applyFilters);
    }

    var status = document.querySelector('[data-control="status"]');
    if (status !== null) {
      status.addEventListener('change', applyFilters);
    }

    document.querySelectorAll('.chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        document.querySelectorAll('.chip').forEach(function (other) {
          other.classList.remove('active');
        });
        chip.classList.add('active');
        applyFilters();
      });
    });

    var sort = document.querySelector('[data-control="sort"]');
    if (sort !== null) {
      sort.addEventListener('change', sortRows);
    }

    document.querySelectorAll('[data-period]').forEach(function (button) {
      button.addEventListener('click', function () {
        var period = button.getAttribute('data-period');
        if (period !== 'monthly' && period !== 'yearly') {
          return;
        }
        write('subtrack.period', period);
        applyPeriod(period);
      });
    });

    var themeButton = document.querySelector('[data-theme-toggle]');
    if (themeButton !== null) {
      themeButton.addEventListener('click', function () {
        var next = currentTheme() === 'dark' ? 'light' : 'dark';
        write('subtrack.theme', next);
        applyTheme(next);
      });
    }

    var resumeStatus = document.querySelector('[data-resume-status]');
    var resumeField = document.querySelector('[data-resume-field]');
    if (resumeStatus !== null && resumeField !== null) {
      var updateResumeField = function () {
        resumeField.hidden = resumeStatus.value !== 'paused';
      };
      updateResumeField();
      resumeStatus.addEventListener('change', updateResumeField);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
`;
