import Vue from 'vue'
import App from './App.vue'
import router from './router'
import {
  Button, Dialog, Dropdown, DropdownItem, DropdownMenu, Form, FormItem, Input, Option,
  Pagination, Popover, Select, Slider, Switch, Table, TableColumn, Loading, Message, MessageBox
} from 'element-ui'
import '@fontsource/b612/latin-400.css'
import '@fontsource/b612/latin-700.css'
import './assets/css/global.css'

[
  Button, Dialog, Dropdown, DropdownItem, DropdownMenu, Form, FormItem, Input, Option,
  Pagination, Popover, Select, Slider, Switch, Table, TableColumn
].forEach(component => Vue.use(component))

Vue.use(Loading.directive)
Vue.prototype.$message = Message
Vue.prototype.$confirm = MessageBox.confirm
Vue.config.productionTip = false

new Vue({ router, render: h => h(App) }).$mount('#app')
