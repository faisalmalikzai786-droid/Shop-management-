/**
 * Strip sensitive fields from a user document or plain object.
 */
const sanitizeUser = (user) => {
  if (!user) return null;

  if (typeof user.toSafeObject === 'function') {
    return user.toSafeObject();
  }

  const source =
    typeof user.toJSON === 'function'
      ? user.toJSON()
      : typeof user.toObject === 'function'
        ? user.toObject()
        : user;

  const id = source._id ?? source.id;

  return {
    _id: id != null ? String(id) : undefined,
    fullName: source.fullName,
    username: source.username,
    role: source.role,
    isActive: source.isActive,
    createdAt: source.createdAt,
    updatedAt: source.updatedAt,
  };
};

module.exports = {
  sanitizeUser,
};
