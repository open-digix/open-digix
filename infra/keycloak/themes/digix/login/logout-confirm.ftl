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
<@layout.registrationLayout hideBackLink=true; section>
<#if section = "header">
  ${msg("logoutConfirmTitle")}
<#elseif section = "form">
  <div class="view-in">
    <h1 class="title">${msg("logoutConfirmTitle")}</h1>
    <p class="lead">${msg("logoutConfirmHeader")}</p>

    <form class="form-actions" action="${url.logoutConfirmAction}" method="POST">
      <input type="hidden" name="session_code" value="${logoutConfirm.code}">
      <button id="kc-logout" class="btn" type="submit" name="confirmLogout">
        <span class="spinner" aria-hidden="true"></span>
        <span class="label">${msg("doLogout")}</span>
        <span class="arrow" aria-hidden="true">→</span>
      </button>
    </form>

    <#if !logoutConfirm.skipLink>
      <#if (client.baseUrl)?has_content>
        <p class="foot"><a href="${client.baseUrl}" class="link">← ${msg("backToApplication")}</a></p>
      <#else>
        <p class="foot"><a href="${url.loginUrl}" class="link">← ${msg("backToLogin")}</a></p>
      </#if>
    </#if>
  </div>
</#if>
</@layout.registrationLayout>
