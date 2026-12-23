import { Component, type ReactNode } from 'react'

/** 꾸미기 효과에서 오류가 나면 효과만 사라지고 나머지 화면(교환·스캔)은 그대로 돌아가게 합니다. */
export class QuietFail extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}
