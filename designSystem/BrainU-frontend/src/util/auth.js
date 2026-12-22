import Cookies from 'js-cookie'

const TokenKey = 'UserToken'

export function getToken() {
  return Cookies.get(TokenKey)
}

export function setToken(token) {
  return Cookies.set(TokenKey, token)
}

export function removeToken() {
  return Cookies.remove(TokenKey)
}

// 当前医生工号，取自 token 的 sub 字段；只用于界面显示，权限仍由后端判断
export function getDoctorId() {
  try {
    const payload = (getToken() || '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(atob(payload)).sub || ''
  } catch (error) {
    return ''
  }
}
