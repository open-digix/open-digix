<#--
  Copyright 2026 DigiX Lab

  Licensed under the Apache License, Version 2.0 (the "License");
  you may not use this file except in compliance with the License.
  You may obtain a copy of the License at

      http://www.apache.org/licenses/LICENSE-2.0

  Unless required by applicable law or agreed to in writing, software
  distributed under the License is distributed on an "AS IS" BASIS,
  WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
  See the License for the specific language governing permissions and
  limitations under the License.
-->

<#import "template.ftl" as layout>
<@layout.registrationLayout displayMessage=!messagesPerField.existsError('password','password-confirm'); section>
<#if section = "header">
  ${msg("updatePasswordTitle")}
<#elseif section = "form">
  <#-- Thanh bước chỉ hợp với luồng "Quên mật khẩu" (reset-credentials). Đăng nhập lần đầu
       bằng mật khẩu tạm hoặc sau khi quản trị đặt lại đi qua required-action: không hiện bước. -->
  <#assign isResetFlow = (url.loginAction!'')?contains("reset-credentials")>
  <#if !isAppInitiatedAction?? && isResetFlow>
    <div class="stepper" aria-label="Tiến trình khôi phục">
      <div class="st done" data-st="1"><b>✓</b>Tài khoản</div>
      <div class="bar done" data-bar="1"></div>
      <div class="st done" data-st="2"><b>✓</b>Kiểm tra email</div>
      <div class="bar done" data-bar="2"></div>
      <div class="st on" data-st="3"><b>3</b>Mật khẩu mới</div>
    </div>
  </#if>

  <div class="view-in">
    <h1 class="title">${msg("updatePasswordTitle")}</h1>
    <#if isResetFlow || isAppInitiatedAction??>
      <p class="lead">Nhập mật khẩu mới cho tài khoản của bạn.</p>
    <#else>
      <p class="lead">Bạn đang dùng mật khẩu tạm do quản trị doanh nghiệp cấp. Hãy đặt mật khẩu riêng để tiếp tục; mật khẩu tạm sẽ hết hiệu lực.</p>
    </#if>

    <form id="kc-passwd-update-form" action="${url.loginAction}" method="post" novalidate>
      <div class="field<#if messagesPerField.existsError('password')> has-error</#if>">
        <label for="password-new">${msg("passwordNew")}</label>
        <div class="input-wrap">
          <input id="password-new" name="password-new" type="password" class="with-toggle js-pass" autofocus autocomplete="new-password" placeholder="••••••••" aria-invalid="<#if messagesPerField.existsError('password')>true<#else>false</#if>"<#if messagesPerField.existsError('password')> aria-describedby="password-new-err"</#if>>
          <button type="button" class="toggle-pass" aria-label="${msg('showPassword')}" aria-pressed="false">
            <svg class="eye-on" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>
            <svg class="eye-off" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 3l18 18M10.6 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>
          </button>
        </div>
        <#if messagesPerField.existsError('password')>
          <p class="field-error" id="password-new-err" aria-live="polite">${kcSanitize(messagesPerField.getFirstError('password'))?no_esc}</p>
        </#if>

        <div class="meter" id="meter" data-level="0" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
        <div class="meter-label"><span>Độ mạnh mật khẩu</span><span id="meter-text">—</span></div>
        <ul class="rules" id="rules">
          <li data-r="len">Ít nhất 8 ký tự</li>
          <li data-r="up">Có chữ hoa</li>
          <li data-r="num">Có chữ số</li>
          <li data-r="sym">Có ký tự đặc biệt</li>
        </ul>
      </div>

      <div class="field<#if messagesPerField.existsError('password-confirm')> has-error</#if>">
        <label for="password-confirm">${msg("passwordConfirm")}</label>
        <div class="input-wrap">
          <input id="password-confirm" name="password-confirm" type="password" class="with-toggle" autocomplete="new-password" placeholder="••••••••" aria-invalid="<#if messagesPerField.existsError('password-confirm')>true<#else>false</#if>"<#if messagesPerField.existsError('password-confirm')> aria-describedby="password-confirm-err"</#if>>
          <button type="button" class="toggle-pass" aria-label="${msg('showPassword')}" aria-pressed="false">
            <svg class="eye-on" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>
            <svg class="eye-off" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 3l18 18M10.6 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>
          </button>
        </div>
        <#if messagesPerField.existsError('password-confirm')>
          <p class="field-error" id="password-confirm-err" aria-live="polite">${kcSanitize(messagesPerField.getFirstError('password-confirm'))?no_esc}</p>
        </#if>
      </div>

      <div class="row">
        <label class="check" for="logout-sessions">
          <input type="checkbox" id="logout-sessions" name="logout-sessions" value="on" checked> ${msg("logoutOtherSessions")}
        </label>
      </div>

      <#if isAppInitiatedAction??>
        <div class="btn-group">
          <button class="btn" type="submit">
            <span class="spinner" aria-hidden="true"></span>
            <span class="label">${msg("doSavePassword")}</span>
            <span class="arrow" aria-hidden="true">→</span>
          </button>
          <button class="btn btn-secondary" type="submit" name="cancel-aia" value="true" formnovalidate>${msg("doCancel")}</button>
        </div>
      <#else>
        <button class="btn" type="submit">
          <span class="spinner" aria-hidden="true"></span>
          <span class="label">${msg("doSavePassword")}</span>
          <span class="arrow" aria-hidden="true">→</span>
        </button>
      </#if>
    </form>
  </div>
</#if>
</@layout.registrationLayout>
