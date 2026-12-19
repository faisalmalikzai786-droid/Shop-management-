/**
 * Format a number as Afghan Afghani (AFN) for display.
 */
export const formatAfn = (value) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return 'AFN 0';

  return `AFN ${number.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
};

export const formatDate = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString();
};

export const formatDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString();
};

export const getApiErrorMessage = (err, fallback = 'Something went wrong') => {
  return err.response?.data?.message || err.message || fallback;
};
